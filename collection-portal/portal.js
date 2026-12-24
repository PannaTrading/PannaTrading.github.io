    let currentUser = null;
    let availableDealers = [];
    let currentTSOMonitorData = null;
    let tsoMonitorViewMode = 'summary';
    const entrySubmitState = { Projection: false, Collection: false };
    const entryDraftPrefix = 'dealer-portal-entry-draft-v1';
    let suppressCollectionDateChange = false;
    const entryRequestIdMap = { Projection: 0, Collection: 0 };

    // --- AUTHENTICATION ---
    function handleLogin() {
      const id = document.getElementById('login-id').value;
      const password = document.getElementById('login-pass');
      const pass = password.value;

      if(!id || !pass) {
        showError('Please enter both ID and password');
        return;
      }

      password.value = '';
      showError('');
      setLoginBusy(true);
      toggleLoader(true);
      collectionRequest("loginUser", [id, pass]).then(res => {
          setLoginBusy(false);
          toggleLoader(false);
          if(res.status === 'success'){
            currentUser = res.user;
            initApp();
          } else {
            showError(res.message);
          }
        }).catch(error => {
          setLoginBusy(false);
          toggleLoader(false);
          showError('Login failed: ' + error.message);
        });
    }

    function initApp() {
      document.getElementById('login-view').classList.add('hidden');
      document.getElementById('app-view').classList.remove('hidden');

      document.getElementById('user-name').innerText = currentUser.name;
      document.getElementById('user-role').innerText = currentUser.role;

      // Role based UI
      if(currentUser.role !== 'TSM' && currentUser.role !== 'TSO') {
        document.getElementById('nav-proj').classList.add('hidden');
        document.getElementById('nav-coll').classList.add('hidden');
      }

      // Show RSM Report for RSM users
      if(currentUser.role === 'RSM') {
        document.getElementById('nav-rsm-report').classList.remove('hidden');
        initRSMReport(); // Initialize RSM report
      }

      // Show ASM Report for ASM users
      if(currentUser.role === 'ASM') {
        document.getElementById('nav-asm-report').classList.remove('hidden');
        initASMReport(); // Initialize ASM report
      }

      // Show Bank Report only for Admin
      if(currentUser.role === 'Admin') {
        document.getElementById('nav-bank-report').classList.remove('hidden');
        document.getElementById('admin-tso-monitor-card').classList.remove('hidden');
      }

      if (currentUser.role === 'TSM' || currentUser.role === 'TSO') {
        nav('coll');
      } else {
        nav('home');
      }
    }

    async function logout() {
      currentUser = null;
      try { await collectionLogout(); } finally { location.reload(); }
    }

    function showError(message) {
      const errorEl = document.getElementById('login-error');
      errorEl.innerText = message;
      if (!message) {
        return;
      }
      setTimeout(() => {
        if (errorEl.innerText === message) {
          errorEl.innerText = '';
        }
      }, 3000);
    }

    // --- NAVIGATION ---
    function nav(viewName) {
      // Hide all views
      document.querySelectorAll('.content-view').forEach(el => el.classList.add('hidden'));

      // Update active nav
      document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
      document.getElementById('nav-'+viewName).classList.add('active');
      // Show selected view
      document.getElementById('view-'+viewName).classList.remove('hidden');

      // Load data for the view
      switch(viewName) {
        case 'home':
          loadDashboard();
          break;
        case 'proj':
          loadEntry('Projection');
          break;
        case 'coll':
          loadEntry('Collection');
          break;
        case 'comparison':
          loadComparison();
          break;
        case 'report':
          loadReport();
          break;
        case 'bank-report':
          loadBankReport();
          break;
        case 'rsm-report':
          loadRSMReport();
          break;
        case 'asm-report':
          loadASMReport();
          break;
      }
    }

    function setLoginBusy(isBusy) {
      const loginBtn = document.getElementById('login-btn');
      const loginBtnText = document.getElementById('login-btn-text');
      if (!loginBtn || !loginBtnText) return;
      loginBtn.disabled = isBusy;
      loginBtnText.innerHTML = isBusy ? '<span class="login-btn-spinner"></span> Signing In...' : 'Login';
    }

    // --- DASHBOARD ---
    function loadDashboard() {
      toggleLoader(true);
      collectionRequest("getDashboardData", []).then(data => {
          toggleLoader(false);
          updateDashboard(data);
          if (currentUser && currentUser.role === 'Admin') {
            initializeTSOMonitorDate();
            loadTSOSubmissionMonitor();
          }
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading dashboard: ' + error.message);
        });
    }

    function updateDashboard(data) {
      document.getElementById('dash-today-col').innerText = formatMoney(data.todayCollection);
      document.getElementById('dash-tmrw-proj').innerText = formatMoney(data.tomorrowProjection);
      document.getElementById('dash-today-rem').innerText = formatMoney(data.todayRemaining);

      document.getElementById('dash-m-col').innerText = formatMoney(data.monthCollection);
      document.getElementById('dash-m-proj').innerText = formatMoney(data.monthProjection);
      document.getElementById('dash-m-fail').innerText = formatMoney(data.monthFail);

      if (data.monthSecondary !== undefined) {
        document.getElementById('dash-m-secondary').innerText = formatMoney(data.monthSecondary);
      }

      document.getElementById('dash-30-s-count').innerText = data.last30SuccessCount;
      document.getElementById('dash-30-s-amt').innerText = formatMoney(data.last30SuccessAmt);
      document.getElementById('dash-30-f-count').innerText = data.last30FailCount;
      document.getElementById('dash-30-f-amt').innerText = formatMoney(data.last30FailAmt);
    }

    function initializeTSOMonitorDate() {
      const dateInput = document.getElementById('admin-tso-monitor-date');
      if (!dateInput) return;
      const today = new Date().toISOString().split('T')[0];
      dateInput.max = today;
      if (!dateInput.value) {
        dateInput.value = today;
      }
    }

    function setTSOMonitorDateShortcut(mode) {
      setTSOMonitorView('summary', true);
      const dateInput = document.getElementById('admin-tso-monitor-date');
      if (!dateInput) return;

      const targetDate = new Date();
      if (mode === 'yesterday') {
        targetDate.setDate(targetDate.getDate() - 1);
      }

      dateInput.value = targetDate.toISOString().split('T')[0];
      loadTSOSubmissionMonitor();
    }

    function setTSOMonitorView(mode, skipReload) {
      tsoMonitorViewMode = mode === 'pending' ? 'pending' : 'summary';

      const pendingButton = document.getElementById('admin-tso-pending-view-btn');
      if (pendingButton) {
        pendingButton.className = tsoMonitorViewMode === 'pending' ? 'filter-btn' : 'reset-btn';
      }

      const summarySection = document.getElementById('admin-tso-summary-stats');
      if (summarySection) {
        summarySection.style.display = tsoMonitorViewMode === 'pending' ? 'none' : '';
      }

      if (!skipReload) {
        loadTSOSubmissionMonitor();
      }
    }

    function loadTSOSubmissionMonitor() {
      if (!currentUser || currentUser.role !== 'Admin') {
        return;
      }

      const dateInput = document.getElementById('admin-tso-monitor-date');
      const selectedDate = dateInput && dateInput.value ? dateInput.value : new Date().toISOString().split('T')[0];

      collectionRequest("getDailyCollectionComplianceMonitor", [selectedDate]).then(data => {
          currentTSOMonitorData = data;
          renderTSOSubmissionMonitor(data);
        }).catch(error => {
          showToast('Error loading TSO monitor: ' + error.message);
        });
    }

    function renderTSOSubmissionMonitor(data) {
      if (!data || data.error) {
        return;
      }

      const summarySection = document.getElementById('admin-tso-summary-stats');
      if (summarySection) {
        summarySection.style.display = tsoMonitorViewMode === 'pending' ? 'none' : '';
      }

      if (tsoMonitorViewMode !== 'pending') {
        document.getElementById('admin-tso-total').innerText = data.totalTSO || 0;
        document.getElementById('admin-tso-submitted').innerText = data.submittedTSO || 0;
        document.getElementById('admin-tso-pending').innerText = data.pendingTSO || 0;
        document.getElementById('admin-tso-compliance').innerText = `${(data.compliance || 0).toFixed(1)}%`;
      }

      populateTSOMonitorRSMOptions(data.rsmOptions || []);

      const pendingList = document.getElementById('admin-tso-pending-list');
      if (!pendingList) return;

      const selectedRSM = document.getElementById('admin-tso-monitor-rsm')?.value || 'all';
      const searchTerm = normalizeTSOMonitorText(document.getElementById('admin-tso-monitor-search')?.value || '');
      const filteredPendingTSOs = (data.pendingTSOs || []).filter(item => {
        if (selectedRSM !== 'all' && (item.rsmKey || '') !== selectedRSM) {
          return false;
        }

        if (!searchTerm) {
          return true;
        }

        const haystack = normalizeTSOMonitorText(`${item.name || ''} ${item.id || ''}`);
        return haystack.indexOf(searchTerm) !== -1;
      });

      if (filteredPendingTSOs.length === 0) {
        pendingList.innerText = 'No pending TSO.';
        return;
      }

      const groupedPendingTSOs = {};
      filteredPendingTSOs.forEach(item => {
        const groupKey = item.rsmKey || '__ungrouped__';
        if (!groupedPendingTSOs[groupKey]) {
          groupedPendingTSOs[groupKey] = {
            rsmName: item.rsmName || 'Unassigned RSM',
            rsmId: item.rsmId || '',
            items: []
          };
        }
        groupedPendingTSOs[groupKey].items.push(item);
      });

      let serial = 1;
      let html = '';
      Object.keys(groupedPendingTSOs)
        .sort((a, b) => groupedPendingTSOs[a].rsmName.localeCompare(groupedPendingTSOs[b].rsmName))
        .forEach(groupKey => {
          const group = groupedPendingTSOs[groupKey];
          html += `
            <div class="card" style="margin-bottom: 10px; padding: 10px 12px;">
              <div style="display:flex; justify-content:space-between; gap:0.75rem; align-items:flex-start; margin-bottom:0.5rem;">
                <div style="font-weight:700; color:#0f172a;">RSM: ${group.rsmName}</div>
                <div class="text-sm" style="color:#475569; white-space:nowrap;">${group.items.length} Pending</div>
              </div>
              ${group.rsmId ? `<div class="text-sm" style="color:#64748b; margin-bottom:0.55rem;">RSM ID: ${group.rsmId}</div>` : ''}
          `;

          group.items.forEach(item => {
            html += `
              <div style="display:flex; justify-content:space-between; gap:0.75rem; padding:0.45rem 0; border-top:1px solid #e5e7eb;">
                <div style="min-width:0;">
                  <div style="font-weight:600; color:#111827;">${serial}. ${item.name || ''}</div>
                  <div class="text-sm" style="color:#64748b;">TSO ID: ${item.id || ''}</div>
                </div>
                <div class="text-sm" style="color:#475569; white-space:nowrap; text-align:right;">${item.lastCollectionDate || 'Never'}</div>
              </div>
            `;
            serial++;
          });

          html += `</div>`;
        });

      setCollectionMarkup(pendingList, html);
    }

    function populateTSOMonitorRSMOptions(options) {
      const select = document.getElementById('admin-tso-monitor-rsm');
      if (!select) {
        return;
      }

      const previousValue = select.value || 'all';
      select.innerHTML = '<option value="all">All RSM</option>';

      options.forEach(option => {
        const item = document.createElement('option');
        item.value = option.key;
        item.textContent = option.name || option.id || 'Unnamed RSM';
        select.appendChild(item);
      });

      const restoredValue = options.some(option => option.key === previousValue) ? previousValue : 'all';
      select.value = restoredValue;
    }

    function normalizeTSOMonitorText(value) {
      return String(value || '').trim().toLowerCase();
    }

    // --- ENTRY FORMS ---
    function loadEntry(type, selectedDate) {
      toggleLoader(true);
      const container = type === 'Projection' ? 'proj-list-container' : 'coll-list-container';
      const dateDisplay = type === 'Projection' ? 'proj-date-display' : 'coll-date-display';
      const dateVal = type === 'Projection' ? 'proj-date-val' : 'coll-date-val';

      const requestId = ++entryRequestIdMap[type];
      document.getElementById(container).innerHTML = '';

      if (type === 'Projection') {
        document.getElementById('monthly-summary-section').style.display = 'none';
      }

      collectionRequest("getEntryData", [type, selectedDate || '']).then(res => {
          if (requestId !== entryRequestIdMap[type]) {
            return;
          }
          toggleLoader(false);

          if (res.error) {
            showToast(res.error);
            return;
          }

          if (type === 'Projection') {
            document.getElementById(dateDisplay).innerText = res.displayDate;
          } else {
            const collDatePicker = document.getElementById('coll-date-picker');
            if (collDatePicker) {
              try {
                suppressCollectionDateChange = true;
                collDatePicker.value = res.targetDate;
                collDatePicker.max = getDhakaDateString();
              } finally {
                suppressCollectionDateChange = false;
              }
            }
          }
          document.getElementById(dateVal).value = res.targetDate;

          renderEntryForm(res, type, container);
          applyEntrySearch(type);

          // Store dealers for report filter
          availableDealers = res.dealers.map(dealer => typeof dealer === 'string' ? dealer : dealer.name);

          // Show monthly summary for projection page (TSM only)
          if (type === 'Projection' && currentUser.role === 'TSM') {
            renderMonthlySummary(res);
          }
        }).catch(error => {
          if (requestId !== entryRequestIdMap[type]) {
            return;
          }
          toggleLoader(false);
          showToast('Error loading form: ' + error.message);
        });
    }

    function handleCollectionDateChange() {
      if (suppressCollectionDateChange) return;
      const picker = document.getElementById('coll-date-picker');
      if (!picker || !picker.value) {
        return;
      }
      loadEntry('Collection', picker.value);
    }

    function renderEntryForm(res, type, containerId) {
      const container = document.getElementById(containerId);
      const draft = readEntryDraft(type);
      let html = '';

      if (res.dealers.length === 0) {
        html = '<div class="p-4 text-center">No dealers assigned</div>';
      } else {
        res.dealers.forEach((dealer, index) => {
          const dealerName = typeof dealer === 'string' ? dealer : dealer.name;
          const dealerCode = typeof dealer === 'string' ? '' : (dealer.code || '');
          const srName = typeof dealer === 'string' ? '' : (dealer.srName || '');
          const existing = res.existing[dealerName] || {target:0, current:0, bank:'', locked:false, status:''};
          const isLocked = !!existing.locked;
          const draftAmount = draft['amount_' + dealerName];
          const draftBank = draft['bank_' + dealerName];
          let contextInfo = '';
          let bankDropdown = '';

          if(type === 'Collection') {
            contextInfo = `<div class="target-text">Target: ${formatMoney(existing.target)}</div>`;

            bankDropdown = `
              <select name="bank_${collectionAttribute(dealerName)}" class="bank-select" data-entry-type="${type}" data-entry-index="${index}" data-entry-dealer="${collectionAttribute(dealerName)}" ${isLocked ? 'data-locked="true" disabled' : ''}>
                <option value="">Select Bank</option>
                ${res.banks.map(bank => `
                  <option value="${collectionAttribute(bank)}" ${((isLocked ? existing.bank : (draftBank !== undefined ? draftBank : existing.bank)) === bank) ? 'selected' : ''}>${collectionAttribute(bank)}</option>
                `).join('')}
              </select>
            `;
          }

          const val = isLocked ? (existing.current || '') : (draftAmount !== undefined ? draftAmount : (existing.current || ''));
          const searchText = `${dealerName} ${dealerCode} ${srName}`.toLowerCase();

          html += `
            <div class="input-card ${isLocked ? 'locked' : ''}" data-entry-card="${type}" data-search-text="${collectionAttribute(searchText)}">
              <div class="dealer-card-meta">
                <div class="font-bold dealer-name">${collectionAttribute(dealerName)}</div>
                ${dealerCode ? `<div class="dealer-code">Code: ${dealerCode}</div>` : ''}
                ${srName ? `<div class="dealer-sr-name">SR: ${srName}</div>` : ''}
                ${isLocked ? `<div class="entry-lock-badge">${existing.status || 'Submitted'} ✓</div>` : ''}
                ${contextInfo}
                ${bankDropdown}
              </div>
              <input type="number" class="amount-input" name="amount_${collectionAttribute(dealerName)}" placeholder="Enter your amount" value="${collectionAttribute(val)}"
                      min="0" inputmode="decimal" enterkeyhint="next"
                     data-entry-type="${type}" data-entry-index="${index}" data-entry-dealer="${collectionAttribute(dealerName)}" ${isLocked ? 'data-locked="true" disabled' : ''}>
            </div>
          `;
        });
      }

      setCollectionMarkup(container, html);
      attachEntryHandlers(type);
      updateEntryDraftStatus(type, getEditableEntryCount(type) === 0 ? 'Submitted' : (draftHasValues(type) ? 'Draft Saved' : 'Ready'));
      calcTotal(type);
      syncEntrySubmitAvailability(type);
      focusFirstEntryInput(type);
    }

    function renderMonthlySummary(data) {
      const container = document.getElementById('monthly-summary-container');
      if (!data.secondaryData || !data.secondaryData.dealerNames) {
        return;
      }

      let html = '';
      const dealers = data.secondaryData.dealerNames || [];
      const dealerSecondary = data.secondaryData.dealerSecondary || {};
      const dealerCollection = data.dealerCollectionThisMonth || {};

      dealers.forEach(dealer => {
        const secondary = dealerSecondary[dealer] || 0;
        const collection = dealerCollection[dealer] || 0;
        const remaining = Math.max(0, secondary - collection);
        const completionRate = secondary > 0 ? (collection / secondary * 100) : 0;

        html += `
          <div style="margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #e5e7eb;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
              <span style="font-size: 14px; font-weight: 500;">${dealer}</span>
              <span style="font-size: 14px; color: #8b5cf6; font-weight: 600;">${formatMoney(secondary)}</span>
            </div>

            <div class="progress-bar">
              <div class="progress-fill progress-collection" style="width: ${Math.min(100, completionRate)}%"></div>
            </div>

            <div style="display: flex; justify-content: space-between; margin-top: 4px; font-size: 12px; color: #6b7280;">
              <span>Collected: ${formatMoney(collection)}</span>
              <span style="color: ${completionRate >= 100 ? '#10b981' : completionRate >= 50 ? '#f59e0b' : '#ef4444'};">
                ${completionRate.toFixed(1)}%
              </span>
              <span>Remaining: ${formatMoney(remaining)}</span>
            </div>
          </div>
        `;
      });

      // Total summary
      const totalSecondary = data.secondaryData.totalSecondaryThisMonth || 0;
      let totalCollection = 0;
      Object.values(dealerCollection).forEach(amt => totalCollection += amt);
      const totalRemaining = Math.max(0, totalSecondary - totalCollection);
      const totalCompletionRate = totalSecondary > 0 ? (totalCollection / totalSecondary * 100) : 0;

      html += `
        <div style="margin-top: 16px; padding-top: 8px; border-top: 2px solid #e5e7eb;">
          <div style="display: flex; justify-content: space-between; font-weight: 600; margin-bottom: 4px;">
            <span>TOTAL</span>
            <span style="color: #8b5cf6;">${formatMoney(totalSecondary)}</span>
          </div>

          <div class="progress-bar">
            <div class="progress-fill progress-collection" style="width: ${Math.min(100, totalCompletionRate)}%"></div>
          </div>

          <div style="display: flex; justify-content: space-between; margin-top: 4px; font-size: 12px;">
            <span>Collected: ${formatMoney(totalCollection)}</span>
            <span style="color: ${totalCompletionRate >= 100 ? '#10b981' : totalCompletionRate >= 50 ? '#f59e0b' : '#ef4444'}; font-weight: 600;">
              ${totalCompletionRate.toFixed(1)}%
            </span>
            <span>Remaining: ${formatMoney(totalRemaining)}</span>
          </div>
        </div>
      `;

      setCollectionMarkup(container, html);
      document.getElementById('monthly-summary-section').style.display = 'block';
    }

    // --- SUBMISSION ---
    function handleSubmit(type) {
      console.log('Submitting:', type);
      if (entrySubmitState[type]) {
        showToast('Submission already in progress.');
        return;
      }

      const formId = type === 'Projection' ? 'form-proj' : 'form-coll';
      const form = document.getElementById(formId);
      const activeDate = type === 'Collection' ? (document.getElementById('coll-date-val')?.value || '') : '';

      if (!form) {
        showToast('Form not found! Please refresh the page.');
        return;
      }

      // Collect form data
      const formData = {};
      const inputs = form.querySelectorAll('input, select');

      inputs.forEach(input => {
        if (!input.disabled && input.name && input.name.trim() !== '') {
          formData[input.name] = input.value;
        }
      });

      if (getEditableEntryCount(type) === 0) {
        showToast('এই এন্ট্রি ইতোমধ্যে জমা হয়েছে।\nপরিবর্তন করা যাবে না।');
        return;
      }

      // Validate
      let hasAmount = false;
      for (let key in formData) {
        if (key.startsWith('amount_')) {
          const amount = parseFloat(formData[key]) || 0;
          if (amount > 0) {
            hasAmount = true;
            break;
          }
        }
      }

      if (!hasAmount) {
        showToast('Please enter at least one amount greater than 0.');
        return;
      }

      if (type === 'Collection') {
        clearInvalidBankHighlights(type);
        for (let key in formData) {
          if (!key.startsWith('amount_')) {
            continue;
          }
          const amount = parseFloat(formData[key]) || 0;
          if (amount <= 0) {
            continue;
          }
          const dealerName = key.replace('amount_', '');
          const bankFieldName = `bank_${dealerName}`;
          const bankSelect = Array.from(form.querySelectorAll('select[name]')).find(select => select.name === bankFieldName);
          if (!formData[bankFieldName]) {
            if (bankSelect) {
              bankSelect.classList.add('invalid-bank');
              bankSelect.focus();
            }
            showToast('অনুগ্রহ করে Cash অথবা একটি Bank নির্বাচন করুন।');
            return;
          }
        }
      }

      // Submit
      entrySubmitState[type] = true;
      setEntrySubmitBusy(type, true);
      toggleLoader(true);
      collectionRequest("submitTransaction", [formData, type]).then(res => {
          entrySubmitState[type] = false;
          setEntrySubmitBusy(type, false);
          toggleLoader(false);
          showToast(res.message);

          if (res.status === 'success') {
            clearEntryDraft(type);
            updateEntryDraftStatus(type, 'Saved');
            // Reload the data
            loadEntry(type, activeDate);
            loadDashboard();
          } else if (res.status === 'validation_error' && res.field) {
            highlightBankField(type, res.field);
          } else if (res.status === 'locked') {
            updateEntryDraftStatus(type, 'Submitted');
            loadEntry(type, activeDate);
          }
        }).catch(error => {
          entrySubmitState[type] = false;
          setEntrySubmitBusy(type, false);
          toggleLoader(false);
          updateEntryDraftStatus(type, 'Draft Saved');
          showToast('Submission failed: ' + error.message);
        });
    }

    function calcTotal(type) {
      const container = type === 'Projection' ? 'proj' : 'coll';
      const formId = `form-${container}`;
      const form = document.getElementById(formId);

      if (!form) return;

      const inputs = form.querySelectorAll('input[name^="amount_"]');
      let total = 0;

      inputs.forEach(input => {
        const val = parseFloat(input.value) || 0;
        total += val;
      });

      document.getElementById(`${container}-total-disp`).innerText = formatMoney(total);
    }

    function getEntryFormId(type) {
      return type === 'Projection' ? 'form-proj' : 'form-coll';
    }

    function getEntryDraftKey(type) {
      const userId = currentUser && currentUser.id ? currentUser.id : 'guest';
      return `${entryDraftPrefix}:${userId}:${type}`;
    }

    function readEntryDraft(type) {
      try {
        return JSON.parse(localStorage.getItem(getEntryDraftKey(type)) || '{}');
      } catch (error) {
        return {};
      }
    }

    function persistEntryDraft(type) {
      const form = document.getElementById(getEntryFormId(type));
      if (!form) return;
      const payload = {};
      form.querySelectorAll('input[name], select[name]').forEach(field => {
        if (field.value !== '') {
          payload[field.name] = field.value;
        }
      });
      try {
        localStorage.setItem(getEntryDraftKey(type), JSON.stringify(payload));
      } catch (error) {}
      updateEntryDraftStatus(type, draftHasValues(type) ? 'Draft Saved' : 'Ready');
    }

    function clearEntryDraft(type) {
      try {
        localStorage.removeItem(getEntryDraftKey(type));
      } catch (error) {}
    }

    function getEditableEntryCount(type) {
      return Array.from(document.querySelectorAll(`[data-entry-type="${type}"].amount-input`))
        .filter(input => !input.disabled).length;
    }

    function draftHasValues(type) {
      const draft = readEntryDraft(type);
      return Object.keys(draft).some(key => key.startsWith('amount_') || key.startsWith('bank_'));
    }

    function updateEntryDraftStatus(type, message) {
      const statusId = type === 'Projection' ? 'proj-draft-status' : 'coll-draft-status';
      const statusEl = document.getElementById(statusId);
      if (statusEl) statusEl.innerText = message;
    }

    function setEntrySubmitBusy(type, isBusy) {
      const btnId = type === 'Projection' ? 'submit-proj-btn' : 'submit-coll-btn';
      const form = document.getElementById(getEntryFormId(type));
      const btn = document.getElementById(btnId);
      if (btn) {
        btn.disabled = isBusy;
        btn.innerText = isBusy ? 'Submitting...' : (type === 'Projection' ? 'Submit Projection' : 'Submit Collection');
      }
      if (form) {
        form.querySelectorAll('button, input, select').forEach(field => {
          if (field.id === btnId) return;
          if (isBusy) {
            field.disabled = true;
            return;
          }
          field.disabled = field.dataset.locked === 'true';
        });
      }
    }

    function syncEntrySubmitAvailability(type) {
      const btnId = type === 'Projection' ? 'submit-proj-btn' : 'submit-coll-btn';
      const btn = document.getElementById(btnId);
      if (!btn || entrySubmitState[type]) return;
      btn.disabled = getEditableEntryCount(type) === 0;
    }

    function clearInvalidBankHighlights(type) {
      const form = document.getElementById(getEntryFormId(type));
      if (!form) return;
      form.querySelectorAll('.bank-select.invalid-bank').forEach(select => {
        select.classList.remove('invalid-bank');
      });
    }

    function highlightBankField(type, fieldName) {
      const form = document.getElementById(getEntryFormId(type));
      if (!form) return;
      clearInvalidBankHighlights(type);
      const target = Array.from(form.querySelectorAll('select[name]')).find(select => select.name === fieldName);
      if (target) {
        target.classList.add('invalid-bank');
        target.focus();
      }
    }

    function attachEntryHandlers(type) {
      const form = document.getElementById(getEntryFormId(type));
      if (!form) return;

      const searchInput = document.getElementById(type === 'Projection' ? 'proj-search' : 'coll-search');
      if (searchInput) {
        searchInput.oninput = () => applyEntrySearch(type);
      }

      form.querySelectorAll('.amount-input').forEach(input => {
        input.addEventListener('focus', () => setActiveEntryCard(input, true));
        input.addEventListener('blur', () => setActiveEntryCard(input, false));
        input.addEventListener('input', () => {
          calcTotal(type);
          persistEntryDraft(type);
        });
        input.addEventListener('keydown', event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            focusNextEntryControl(type, input);
          }
        });
      });

      form.querySelectorAll('.bank-select').forEach(select => {
        select.addEventListener('focus', () => setActiveEntryCard(select, true));
        select.addEventListener('blur', () => setActiveEntryCard(select, false));
        select.addEventListener('change', () => {
          select.classList.remove('invalid-bank');
          persistEntryDraft(type);
          focusNextEntryControl(type, select, true);
        });
      });
    }

    function setActiveEntryCard(field, isActive) {
      const card = field.closest('.input-card');
      if (card) {
        card.classList.toggle('active', isActive);
      }
    }

    function focusNextEntryControl(type, field, fromSelect) {
      const card = field.closest('.input-card');
      if (!card) return;
      const amountInput = card.querySelector('.amount-input');
      const bankSelect = card.querySelector('.bank-select');

      if (
        !fromSelect &&
        type === 'Collection' &&
        amountInput &&
        bankSelect &&
        (parseFloat(amountInput.value) || 0) > 0 &&
        !bankSelect.value
      ) {
        bankSelect.focus();
        return;
      }

      const fields = Array.from(document.querySelectorAll(`[data-entry-type="${type}"].amount-input`))
        .filter(input => input.closest('.input-card') && input.closest('.input-card').style.display !== 'none');
      const currentIndex = fields.indexOf(amountInput || field);
      const nextInput = fields[currentIndex + 1];
      if (nextInput) {
        nextInput.focus();
        nextInput.select();
      }
    }

    function focusFirstEntryInput(type) {
      if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

      const searchInput = document.getElementById(type === 'Projection' ? 'proj-search' : 'coll-search');
      if (searchInput && searchInput.value) {
        searchInput.focus();
        return;
      }
      const firstVisible = Array.from(document.querySelectorAll(`[data-entry-type="${type}"].amount-input`))
        .find(input => input.closest('.input-card') && input.closest('.input-card').style.display !== 'none');
      if (firstVisible) {
        firstVisible.focus();
      }
    }

    function applyEntrySearch(type) {
      const searchInput = document.getElementById(type === 'Projection' ? 'proj-search' : 'coll-search');
      const term = (searchInput && searchInput.value ? searchInput.value : '').trim().toLowerCase();
      const cards = document.querySelectorAll(`[data-entry-card="${type}"]`);
      let visibleCount = 0;
      cards.forEach(card => {
        const searchText = card.getAttribute('data-search-text') || '';
        const isVisible = !term || searchText.includes(term);
        card.style.display = isVisible ? '' : 'none';
        if (isVisible) visibleCount++;
      });
      const countEl = document.getElementById(type === 'Projection' ? 'proj-visible-count' : 'coll-visible-count');
      if (countEl) countEl.innerText = `${visibleCount} dealer${visibleCount === 1 ? '' : 's'} visible`;
    }

    // --- COMPARISON ---
    function loadComparison() {
      toggleLoader(true);
      collectionRequest("getDealerWiseComparison", []).then(data => {
          toggleLoader(false);
          renderComparisonData(data);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading comparison: ' + error.message);
        });
    }

    function renderComparisonData(data) {
      const title = document.getElementById('comparison-title');
      const roleTitle = document.getElementById('role-summary-title');

      if (currentUser.role === 'TSM') {
        title.innerText = "Today's Dealer Performance";
        roleTitle.innerText = "Dealer-wise Summary";
        document.getElementById('dealer-wise-section').style.display = 'block';
        renderDealerWiseDetails(data.dealerWise);
      } else {
        title.innerText = "Today's Team Performance";
        roleTitle.innerText = currentUser.role + "-wise Summary";
        document.getElementById('dealer-wise-section').style.display = 'none';
      }

      renderRoleWiseSummary(data.roleWise);
    }

    function renderRoleWiseSummary(roleWise) {
      const container = document.getElementById('role-wise-container');

      if (!roleWise || roleWise.length === 0) {
        container.innerHTML = '<div class="empty-state">No data available for today</div>';
        return;
      }

      let html = `
        <div class="table-scroll">
        <table class="comparison-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Count</th>
              <th>Projection</th>
              <th>Collection</th>
              <th>Gap</th>
              <th>Completion</th>
            </tr>
          </thead>
          <tbody>
      `;

      roleWise.forEach(item => {
        const gap = item.gap;
        const gapClass = gap <= 0 ? 'gap-positive' : 'gap-negative';
        const completionClass = getCompletionClass(item.completion);
        const gapDisplay = gap <= 0 ? '✓' : formatMoney(gap);
        const count = item.dealerCount || item.tsmCount || item.rsmCount || 0;

        html += `
          <tr class="expandable-row" data-collection-action="expand" data-key="${collectionAttribute(currentUser.role === 'ASM' ? (item.rsmId || '') : (currentUser.role === 'Admin' ? (item.asmId || '') : ''))}">
            <td data-label="Name" style="font-weight: 600;">${item.name}</td>
            <td data-label="Count">${count}</td>
            <td data-label="Projection">${formatMoney(item.projection)}</td>
            <td data-label="Collection">${formatMoney(item.collection)}</td>
            <td data-label="Gap" class="${gapClass}">${gapDisplay}</td>
            <td data-label="Completion" class="${completionClass}">${item.completion.toFixed(1)}%</td>
          </tr>
        `;
      });

      html += '</tbody></table></div>';
      setCollectionMarkup(container, html);
    }

    function expandView(id) {
      if (!id) return;

      toggleLoader(true);
      collectionRequest("getDealerWiseComparison", [id]).then(data => {
          toggleLoader(false);
          renderComparisonData(data);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading details: ' + error.message);
        });
    }

    function renderDealerWiseDetails(dealerWise) {
      const container = document.getElementById('dealer-wise-container');

      if (!dealerWise || dealerWise.length === 0) {
        container.innerHTML = '<div class="empty-state">No dealer data available</div>';
        return;
      }

      let html = `
        <div class="table-scroll">
        <table class="comparison-table">
          <thead>
            <tr>
              <th>Dealer</th>
              <th>Projection</th>
              <th>Collection</th>
              <th>Gap</th>
              <th>Completion</th>
            </tr>
          </thead>
          <tbody>
      `;

      dealerWise.forEach(item => {
        const gap = item.gap;
        const gapClass = gap <= 0 ? 'gap-positive' : 'gap-negative';
        const completionClass = getCompletionClass(item.completion);
        const gapDisplay = gap <= 0 ? '✓' : formatMoney(gap);

        html += `
          <tr>
            <td data-label="Dealer" style="font-weight: 600;">${item.dealer}</td>
            <td data-label="Projection">${formatMoney(item.projection)}</td>
            <td data-label="Collection">${formatMoney(item.collection)}</td>
            <td data-label="Gap" class="${gapClass}">${gapDisplay}</td>
            <td data-label="Completion" class="${completionClass}">${item.completion.toFixed(1)}%</td>
          </tr>
        `;
      });

      html += '</tbody></table></div>';
      setCollectionMarkup(container, html);
    }

    function getCompletionClass(percentage) {
      if (percentage >= 100) return 'completion-high';
      if (percentage >= 50) return 'completion-medium';
      return 'completion-low';
    }

    // --- REPORT ---
    function loadReport() { ensureReportEnhancements();
      // Set today's date
      const today = new Date().toISOString().split('T')[0];
      document.getElementById('fromDateFilter').value = today.slice(0, 8) + '01';
      document.getElementById('toDateFilter').value = today;

      // Populate dealer dropdown
      const dealerFilter = document.getElementById('dealerFilter');
      dealerFilter.innerHTML = '<option value="all">All Dealers</option>';

      if (availableDealers.length > 0) {
        populateDealerDropdown(availableDealers);
        applyReportFilters();
        return;
      }

      toggleLoader(true);
      collectionRequest("getAccessibleDealers", []).then(dealers => {
          toggleLoader(false);
          availableDealers = Array.isArray(dealers) ? dealers : [];
          if (availableDealers.length > 0) {
            populateDealerDropdown(availableDealers);
          }
          applyReportFilters();
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading dealers: ' + error.message);
          applyReportFilters();
        });
    }

    function populateDealerDropdown(dealers) {
      const dealerFilter = document.getElementById('dealerFilter');
      dealers.forEach(dealer => {
        const option = document.createElement('option');
        option.value = dealer;
        option.textContent = dealer.length > 30 ? dealer.substring(0, 27) + '...' : dealer;
        option.title = dealer;
        dealerFilter.appendChild(option);
      });
    }

    function ensureReportEnhancements(){var from=document.getElementById('fromDateFilter');if(!from)return;if(!document.getElementById('report-presets')){var bar=document.createElement('div');bar.id='report-presets';bar.style.cssText='display:flex;gap:8px;flex-wrap:wrap;margin:10px 0;grid-column:1/-1';['Today','This Month','Last 30 Days'].forEach(function(label){var b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='padding:8px 14px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;cursor:pointer;font-weight:600';b.onclick=function(){applyReportPreset(label);};bar.appendChild(b);});var group=from.closest('.filter-group')||from.parentElement;group.parentElement.insertBefore(bar,group.nextSibling);}var container=document.getElementById('report-container')||document.getElementById('report-list');if(container&&!document.getElementById('report-date-grouped')){var box=document.createElement('div');box.id='report-date-grouped';box.style.cssText='margin:16px 0;overflow-x:auto';container.parentElement.insertBefore(box,container);}} function reportIso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');} function applyReportPreset(label){var now=new Date();var from=new Date(now);if(label==='This Month'){from=new Date(now.getFullYear(),now.getMonth(),1);}else if(label==='Last 30 Days'){from.setDate(now.getDate()-29);}document.getElementById('fromDateFilter').value=reportIso(from);document.getElementById('toDateFilter').value=reportIso(now);applyReportFilters();} function setReportLoading(){ensureReportEnhancements();var __db=document.getElementById('dealer-wise-summary');if(__db){__db.style.transition='opacity .2s ease';__db.style.opacity='0.55';__db.setAttribute('aria-busy','true');}document.querySelectorAll('#report-container .empty-state,#report-list .empty-state,#report-empty-state').forEach(function(el){el.style.display='none';});var box=document.getElementById('report-date-grouped');if(box)box.innerHTML='<div style="padding:14px;color:#475569;font-weight:600">Loading report...</div>';} function renderDealerGroupedTotals(data){try{var box=document.getElementById('dealer-wise-summary');if(!box){box=document.createElement('div');box.id='dealer-wise-summary';box.setAttribute('aria-live','polite');var ref=document.getElementById('report-date-grouped')||document.getElementById('report-container');if(ref&&ref.parentNode)ref.parentNode.insertBefore(box,ref);}var map={};(data||[]).forEach(function(e){var name=String(e.dealer||e.dealerName||'Unknown Dealer').trim()||'Unknown Dealer';if(!map[name])map[name]={name:name,n:0,c:0,p:0};map[name].n++;var a=Number(e.amount)||0;if(e.type==='Collection')map[name].c+=a;else if(e.type==='Projection')map[name].p+=a;});var list=Object.keys(map).map(function(k){return map[k];}).sort(function(a,b){return b.c-a.c||b.p-a.p||a.name.localeCompare(b.name);});box.style.opacity='';box.removeAttribute('aria-busy');if(!list.length){box.innerHTML='';return;}var tn=0,tc=0,tp=0;var esc=function(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');};var fmt=function(v){return '৳'+Number(v||0).toLocaleString('en-IN');};var h='<div class="card" style="padding:16px;margin:12px 0;overflow-x:auto;"><h3 style="margin:0 0 12px;">Dealer-wise Sum</h3><table style="width:100%;border-collapse:collapse;min-width:560px;"><thead><tr><th style="text-align:left;padding:8px;">Dealer</th><th style="text-align:right;padding:8px;">Entries</th><th style="text-align:right;padding:8px;">Total Collection</th><th style="text-align:right;padding:8px;">Total Projection</th></tr></thead><tbody>';list.forEach(function(r){tn+=r.n;tc+=r.c;tp+=r.p;h+='<tr><td style="padding:8px;">'+esc(r.name)+'</td><td style="text-align:right;padding:8px;">'+r.n+'</td><td style="text-align:right;padding:8px;">'+fmt(r.c)+'</td><td style="text-align:right;padding:8px;">'+fmt(r.p)+'</td></tr>';});h+='</tbody><tfoot><tr><td style="padding:8px;font-weight:700;">Grand Total</td><td style="text-align:right;padding:8px;font-weight:700;">'+tn+'</td><td style="text-align:right;padding:8px;font-weight:700;">'+fmt(tc)+'</td><td style="text-align:right;padding:8px;font-weight:700;">'+fmt(tp)+'</td></tr></tfoot></table></div>';box.innerHTML=h;}catch(err){}} function renderDateGroupedTotals(data){ensureReportEnhancements();var box=document.getElementById('report-date-grouped');if(!box)return;var groups={};(data||[]).forEach(function(item){var d=item.date||'';if(!d&&item.timestamp){var t=new Date(item.timestamp);if(!isNaN(t))d=reportIso(t);}if(!d)d='-';if(!groups[d])groups[d]={entries:0,collection:0,projection:0};groups[d].entries++;if(item.type==='Collection')groups[d].collection+=Number(item.amount)||0;else if(item.type==='Projection')groups[d].projection+=Number(item.amount)||0;});var fmt=function(n){return formatMoney(n);};var gt={entries:0,collection:0,projection:0};var rows=Object.keys(groups).sort().map(function(d){var g=groups[d];gt.entries+=g.entries;gt.collection+=g.collection;gt.projection+=g.projection;return '<tr><td>'+d+'</td><td>'+g.entries+'</td><td>'+fmt(g.collection)+'</td><td>'+fmt(g.projection)+'</td></tr>';}).join('');box.innerHTML='<style>#report-date-grouped td{padding:10px;border-bottom:1px solid #e2e8f0}#report-date-grouped th{text-align:left;padding:10px;border-bottom:2px solid #e2e8f0}</style><h3 style="margin:0 0 8px">Date-wise Totals</h3><table style="width:100%;border-collapse:collapse;background:#fff"><thead><tr><th>Date</th><th>Entries</th><th>Collection</th><th>Projection</th></tr></thead><tbody>'+rows+'</tbody><tfoot><tr style="font-weight:700;background:#f1f5f9"><td>Grand Total</td><td>'+gt.entries+'</td><td>'+fmt(gt.collection)+'</td><td>'+fmt(gt.projection)+'</td></tr></tfoot></table>';} function applyReportFilters() {
      const fromDate = document.getElementById('fromDateFilter').value;
      const toDate = document.getElementById('toDateFilter').value;
      const selectedDealer = document.getElementById('dealerFilter').value;

      if (!fromDate || !toDate) {
        showToast('Please select From Date and To Date');
        return;
      }
      if (fromDate > toDate) {
        showToast('From Date cannot be after To Date');
        return;
      }

      toggleLoader(true);
      setReportLoading(); collectionRequest("getFilteredReportData", [fromDate, toDate, selectedDealer]).then(data => {
          toggleLoader(false);
          renderFilteredReport(data, fromDate, selectedDealer);
          updateReportSummary(data);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading report: ' + error.message);
        });
    }

    function resetReportFilters() {
      const today = new Date().toISOString().split('T')[0];
      document.getElementById('fromDateFilter').value = today.slice(0, 8) + '01';
      document.getElementById('toDateFilter').value = today;
      document.getElementById('dealerFilter').value = 'all';
      applyReportFilters();
    }

    function renderFilteredReport(reportData, selectedDate, selectedDealer) { renderDateGroupedTotals(reportData);renderDealerGroupedTotals(reportData);
      const container = document.getElementById('report-container');
      const emptyState = document.getElementById('report-empty-state');

      if (!reportData || reportData.length === 0) {
        container.style.display = 'none';
        emptyState.style.display = 'block';
        setCollectionMarkup(emptyState, `
          <i>📭</i>
          <h4>No Data Found</h4>
          <p class="text-sm">No transactions found for the selected filters</p>
        `);
        return;
      }

      emptyState.style.display = 'none';
      container.style.display = 'block';

      let html = '';

      reportData.forEach(entry => {
        const typeColor = entry.type === 'Projection' ? '#2563eb' : '#10b981';
        const typeIcon = entry.type === 'Projection' ? '📈' : '💰';
        const time = new Date(entry.timestamp).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        });

        html += `
          <div class="card" style="margin-bottom: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start;">
              <div style="flex: 1;">
                <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
                  <span style="background: ${typeColor}; color: white; padding: 2px 8px; border-radius: 12px; font-size: 0.75rem; font-weight: bold;">
                    ${entry.type}
                  </span>
                  <span class="text-sm">${time}</span>
                </div>
                <div class="text-sm" style="color: #6b7280; line-height: 1.4;">
                  <div>Date: ${entry.date || ''}</div>
                  <div>Dealer: ${entry.dealer}</div>
                  <div>TSM: ${entry.tsm}</div>
                  ${entry.bank ? `<div>Bank: ${entry.bank}</div>` : ''}
                </div>
              </div>
              <div style="text-align: right;">
                <div class="font-bold" style="font-size: 1.25rem; color: ${typeColor};">${formatMoney(entry.amount)}</div>
                <div class="text-sm" style="color: #9ca3af; margin-top: 2px;">
                  ${typeIcon}
                </div>
              </div>
            </div>
          </div>
        `;
      });

      setCollectionMarkup(container, html);
    }

    function updateReportSummary(data) { renderDealerGroupedTotals(data);
      const summarySection = document.getElementById('reportSummary');

      if (!data || data.length === 0) {
        summarySection.style.display = 'none';
        return;
      }

      let totalEntries = data.length;
      let totalProjection = 0;
      let totalCollection = 0;

      data.forEach(entry => {
        if (entry.type === 'Projection') {
          totalProjection += entry.amount;
        } else if (entry.type === 'Collection') {
          totalCollection += entry.amount;
        }
      });

      const completionRate = totalProjection > 0 ? Math.round((totalCollection / totalProjection) * 100) : 0;

      document.getElementById('totalEntries').textContent = totalEntries;
      document.getElementById('totalProjection').textContent = formatMoney(totalProjection);
      document.getElementById('totalCollection').textContent = formatMoney(totalCollection);
      document.getElementById('completionRate').textContent = completionRate + '%';

      summarySection.style.display = 'flex';
    }

    // --- BANK REPORT ---
    function getBankReportFilterOptions() {
      const type = document.getElementById('bank-report-filter-type')?.value || 'today';
      const date = document.getElementById('bank-report-date')?.value || '';
      const month = document.getElementById('bank-report-month')?.value || '';
      const rsm = document.getElementById('bank-report-rsm')?.value || 'all';
      return { type, date, month, rsm };
    }

    function handleBankReportFilterTypeChange() {
      const type = document.getElementById('bank-report-filter-type').value;
      const dateGroup = document.getElementById('bank-report-date-group');
      const monthGroup = document.getElementById('bank-report-month-group');

      if (dateGroup) {
        dateGroup.style.display = type === 'specific_date' ? '' : 'none';
      }
      if (monthGroup) {
        monthGroup.style.display = type === 'monthly' ? '' : 'none';
      }
    }

    function initializeBankReportFilters() {
      const today = new Date().toISOString().split('T')[0];
      const currentMonth = today.substring(0, 7);
      const typeSelect = document.getElementById('bank-report-filter-type');
      const dateInput = document.getElementById('bank-report-date');
      const monthInput = document.getElementById('bank-report-month');

      if (dateInput) {
        dateInput.max = today;
      }
      if (monthInput) {
        monthInput.max = currentMonth;
      }

      if (typeSelect && !typeSelect.dataset.initialized) {
        typeSelect.dataset.initialized = 'true';
      }
      if (dateInput && !dateInput.value) {
        dateInput.value = today;
      }
      if (monthInput && !monthInput.value) {
        monthInput.value = currentMonth;
      }

      handleBankReportFilterTypeChange();
    }

    function ensureBankReportRSMOptions(onReady) {
      const select = document.getElementById('bank-report-rsm');
      if (!select || select.dataset.loaded === 'true') {
        return true;
      }

      toggleLoader(true);
      collectionRequest("getBankReportRSMOptions", []).then(options => {
          toggleLoader(false);
          select.innerHTML = '<option value="all">All RSM</option>';
          (Array.isArray(options) ? options : []).forEach(label => {
            const option = document.createElement('option');
            option.value = label;
            option.textContent = label;
            select.appendChild(option);
          });
          select.dataset.loaded = 'true';
          if (onReady) onReady();
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading RSM list: ' + error.message);
          select.dataset.loaded = 'true';
          if (onReady) onReady();
        });

      return false;
    }

    function applyBankReportFilters() {
      const filter = getBankReportFilterOptions();

      if (filter.type === 'specific_date' && !filter.date) {
        showToast('Please select a date');
        return;
      }

      if (filter.type === 'monthly' && !filter.month) {
        showToast('Please select a month');
        return;
      }

      loadBankReport(null, filter);
    }

    function loadBankReport(selectedBank, filterOptions) {
      initializeBankReportFilters();
      if (!ensureBankReportRSMOptions(() => loadBankReport(selectedBank, filterOptions))) {
        return;
      }
      if (!filterOptions && !selectedBank) {
        document.getElementById('bank-report-filter-type').value = 'today';
        document.getElementById('bank-report-rsm').value = 'all';
        handleBankReportFilterTypeChange();
      }
      toggleLoader(true);
      const filter = filterOptions || getBankReportFilterOptions();
      collectionRequest("getBankWiseReport", [selectedBank || null, filter]).then(data => {
          toggleLoader(false);
          renderBankReport(data);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading bank report: ' + error.message);
        });
    }

    function renderBankReport(data) {
      const container = document.getElementById('bank-report-container');

      if (data.error) {
        setCollectionMarkup(container, `<div class="empty-state">${collectionAttribute(data.error)}</div>`);
        return;
      }

      let html = `
        <div style="margin-bottom: 20px;">
          <h4 style="margin: 0 0 12px 0;">Collection Summary</h4>
          <div class="summary-card">
            <p style="margin: 0; color: #6b7280;">Report Date: ${data.reportDate}</p>
          </div>
        </div>
      `;

      // Bank Summary
      html += `
        <div style="margin-bottom: 24px;">
          <h4 style="margin: 0 0 12px 0;">Bank-wise Summary</h4>
          <div class="table-scroll">
          <table class="comparison-table">
            <thead>
              <tr>
                <th>Bank</th>
                <th>Transactions</th>
                <th>Total Amount</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
      `;

      data.bankSummary.forEach(bank => {
        html += `
          <tr>
            <td data-label="Bank" style="font-weight: 600;">${bank.bank}</td>
            <td data-label="Transactions">${bank.count}</td>
            <td data-label="Total Amount">${formatMoney(bank.total)}</td>
            <td data-label="Action">
              <button data-collection-action="bank" data-bank="${collectionAttribute(bank.bank)}"
                      style="padding: 4px 8px; font-size: 12px; background: var(--primary); color: white; border: none; border-radius: 4px; cursor: pointer;">
                View Details
              </button>
            </td>
          </tr>
        `;
      });

      html += `</tbody></table></div></div>`;

      // RSM Details if a bank is selected
      if (data.selectedBank) {
        html += `
          <div style="margin-bottom: 24px;">
            <h4 style="margin: 0 0 12px 0;">RSM-wise Details for ${data.selectedBank}</h4>
            <button data-collection-action="all-banks" class="back-button">Back to All Banks</button>

            <div class="table-scroll">
            <table class="comparison-table">
              <thead>
                <tr>
                  <th>RSM ID</th>
                  <th>Transactions</th>
                  <th>Total Amount</th>
                </tr>
              </thead>
              <tbody>
        `;

        data.rsmSummary.forEach(rsm => {
          html += `
            <tr>
              <td data-label="RSM ID" style="font-weight: 600;">${rsm.rsmId}</td>
              <td data-label="Transactions">${rsm.count}</td>
              <td data-label="Total Amount">${formatMoney(rsm.total)}</td>
            </tr>
          `;
        });

        html += `</tbody></table></div></div>`;
      }

      setCollectionMarkup(container, html);
    }

    function viewBankDetails(bankName) {
      toggleLoader(true);
      const filter = getBankReportFilterOptions();
      collectionRequest("getBankWiseReport", [bankName, filter]).then(data => {
          toggleLoader(false);
          renderBankReport(data);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading bank details: ' + error.message);
        });
    }

    // --- RSM REPORT FUNCTIONS ---
    function initRSMReport() {
      // Set current month as default
      const now = new Date();
      const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      const monthFilter = document.getElementById('rsm-month-filter');
      if (monthFilter) {
        monthFilter.value = currentMonth;
      }
    }

    function loadRSMReport() {
      const selectedMonth = document.getElementById('rsm-month-filter').value;

      if (!selectedMonth) {
        showToast('Please select a month');
        return;
      }

      toggleLoader(true);
      collectionRequest("getRSMMonthlyReport", [selectedMonth]).then(data => {
          toggleLoader(false);
          renderTSMSummary(data, selectedMonth);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading RSM report: ' + error.message);
        });
    }

    function renderTSMSummary(data, month) {
      const container = document.getElementById('tsm-summary-container');
      const dealerDetails = document.getElementById('dealer-details-container');

      // Hide dealer details, show TSM list
      dealerDetails.classList.add('hidden');
      container.style.display = 'block';

      if (!data || data.length === 0) {
        setCollectionMarkup(container, `
          <div class="empty-state">
            <i>📭</i>
            <h4>No Data Found</h4>
            <p class="text-sm">No TSM data found for ${month}</p>
            <p class="text-sm" style="margin-top: 8px;">Make sure:</p>
            <ul style="text-align: left; font-size: 0.75rem; color: #6b7280; margin: 8px 0; padding-left: 20px;">
              <li>You are logged in as RSM</li>
              <li>TSMs are assigned to your RSM ID in Hierarchy sheet</li>
              <li>Selected month has transaction data in Data sheet</li>
            </ul>
          </div>
        `);
        return;
      }

      let html = `
        <div class="summary-card" style="margin-bottom: 16px;">
          <h5 style="margin: 0 0 8px 0;">Month: ${month}</h5>
          <div style="display: flex; justify-content: space-between; font-size: 12px; color: #6b7280;">
            <span>Total TSM: ${data.length}</span>
            <span>Click "View Dealers" to see dealer-wise details</span>
          </div>
        </div>

        <div class="table-scroll">
          <table class="comparison-table">
            <thead>
              <tr>
                <th>TSM ID</th>
                <th>Dealers</th>
                <th>Monthly Sales</th>
                <th>Monthly Projection</th>
                <th>Monthly Collection</th>
                <th>Gap (Sales - Collection)</th>
                <th>Completion %</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
      `;

      data.forEach(tsm => {
        const gap = tsm.gap !== undefined ? tsm.gap : (tsm.monthlySales - tsm.monthCollection);
        const completion = tsm.completion !== undefined ? tsm.completion :
                          (tsm.monthlySales > 0 ? (tsm.monthCollection / tsm.monthlySales * 100) : 0);
        const completionClass = getCompletionClass(completion);
        const gapClass = gap <= 0 ? 'gap-positive' : 'gap-negative';
        const gapDisplay = gap <= 0 ? '✓' : formatMoney(gap);
        const dealerCount = tsm.dealersCount || 0;

        html += `
          <tr>
            <td data-label="TSM ID" style="font-weight: 600;">${tsm.tsmName}</td>
            <td data-label="Dealers">${dealerCount}</td>
            <td data-label="Monthly Sales" style="font-weight: 600; color: #8b5cf6;">${formatMoney(tsm.monthlySales)}</td>
            <td data-label="Monthly Projection">${formatMoney(tsm.monthProjection)}</td>
            <td data-label="Monthly Collection">${formatMoney(tsm.monthCollection)}</td>
            <td data-label="Gap" class="${gapClass}">${gapDisplay}</td>
            <td data-label="Completion" class="${completionClass}">${completion.toFixed(1)}%</td>
            <td data-label="Action">
              <button data-collection-action="rsm-dealers" data-tsm="${collectionAttribute(tsm.tsmId)}" data-month="${collectionAttribute(month)}" data-label="${collectionAttribute(tsm.tsmName)}"
                      style="padding: 4px 8px; font-size: 12px; background: var(--primary); color: white; border: none; border-radius: 4px; cursor: pointer;">
                View Dealers
              </button>
            </td>
          </tr>
        `;
      });

      // Add totals row
      const totals = data.reduce((acc, tsm) => {
        acc.sales += tsm.monthlySales || 0;
        acc.projection += tsm.monthProjection || 0;
        acc.collection += tsm.monthCollection || 0;
        acc.dealers += tsm.dealersCount || 0;
        return acc;
      }, { sales: 0, projection: 0, collection: 0, dealers: 0 });

      const totalGap = totals.sales - totals.collection;
      const totalCompletion = totals.sales > 0 ? (totals.collection / totals.sales * 100) : 0;
      const totalGapClass = totalGap <= 0 ? 'gap-positive' : 'gap-negative';
      const totalGapDisplay = totalGap <= 0 ? '✓' : formatMoney(totalGap);

      html += `
            </tbody>
            <tfoot style="background-color: #f8fafc; font-weight: bold;">
              <tr>
                <td data-label="TSM ID">TOTAL</td>
                <td data-label="Dealers">${totals.dealers}</td>
                <td data-label="Monthly Sales" style="color: #8b5cf6;">${formatMoney(totals.sales)}</td>
                <td data-label="Monthly Projection">${formatMoney(totals.projection)}</td>
                <td data-label="Monthly Collection">${formatMoney(totals.collection)}</td>
                <td data-label="Gap" class="${totalGapClass}">${totalGapDisplay}</td>
                <td data-label="Completion" class="${getCompletionClass(totalCompletion)}">${totalCompletion.toFixed(1)}%</td>
                <td data-label="Action"></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="summary-card" style="margin-top: 16px;">
          <h5 style="margin: 0 0 12px 0;">Summary Statistics</h5>
          <div style="display: flex; gap: 20px; flex-wrap: wrap;">
            <div style="flex: 1; min-width: 120px;">
              <div style="font-size: 0.75rem; color: #6b7280; margin-bottom: 4px;">Total Sales Target</div>
              <div style="font-size: 1.25rem; font-weight: 700; color: #8b5cf6;">${formatMoney(totals.sales)}</div>
            </div>
            <div style="flex: 1; min-width: 120px;">
              <div style="font-size: 0.75rem; color: #6b7280; margin-bottom: 4px;">Total Collection</div>
              <div style="font-size: 1.25rem; font-weight: 700; color: #10b981;">${formatMoney(totals.collection)}</div>
            </div>
            <div style="flex: 1; min-width: 120px;">
              <div style="font-size: 0.75rem; color: #6b7280; margin-bottom: 4px;">Total Gap</div>
              <div style="font-size: 1.25rem; font-weight: 700;" class="${totalGapClass}">${totalGapDisplay}</div>
            </div>
            <div style="flex: 1; min-width: 120px;">
              <div style="font-size: 0.75rem; color: #6b7280; margin-bottom: 4px;">Overall Completion</div>
              <div style="font-size: 1.25rem; font-weight: 700;" class="${getCompletionClass(totalCompletion)}">
                ${totalCompletion.toFixed(1)}%
              </div>
            </div>
          </div>
        </div>
      `;

      setCollectionMarkup(container, html);
    }

    function viewTSMDealers(tsmId, month, tsmName) {
      toggleLoader(true);
      collectionRequest("getTSMDealersReport", [tsmId, month]).then(data => {
          toggleLoader(false);
          renderDealerDetails(data, tsmId, month, tsmName);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading dealer details: ' + error.message);
        });
    }

    function renderDealerDetails(data, tsmId, month, tsmName) {
      const container = document.getElementById('tsm-summary-container');
      const dealerContainer = document.getElementById('dealer-details-container');
      const title = document.getElementById('dealer-details-title');
      const content = document.getElementById('dealer-details-content');

      // Hide TSM list, show dealer details
      container.style.display = 'none';
      dealerContainer.classList.remove('hidden');

      title.innerText = `${tsmName} - Dealer-wise Performance (${month})`;

      if (!data || data.length === 0) {
        setCollectionMarkup(content, `
          <div class="empty-state">
            <i>📭</i>
            <h4>No Dealer Data Found</h4>
            <p class="text-sm">No dealer data found for this TSM</p>
          </div>
        `);
        return;
      }

      let html = `
        <div class="summary-card" style="margin-bottom: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div style="font-weight: 600;">TSM: ${tsmName}</div>
              <div style="font-size: 12px; color: #6b7280;">Month: ${month}</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 12px; color: #6b7280;">Total Dealers: ${data.length}</div>
            </div>
          </div>
        </div>

        <div class="table-scroll">
          <table class="comparison-table">
            <thead>
              <tr>
                <th>Dealer Name</th>
                <th>Secondary Sales</th>
                <th>Collection</th>
                <th>Gap (Sales - Collection)</th>
                <th>Completion %</th>
              </tr>
            </thead>
            <tbody>
      `;

      data.forEach(dealer => {
        const sales = dealer.monthlySales || 0;
        const collection = dealer.monthCollection || 0;
        const gap = sales - collection;
        const completion = dealer.completionRate || (sales > 0 ? (collection / sales * 100) : 0);
        const completionClass = completion >= 100 ? 'completion-high' :
                              completion >= 50 ? 'completion-medium' : 'completion-low';
        const gapClass = gap <= 0 ? 'gap-positive' : 'gap-negative';
        const gapDisplay = gap <= 0 ? '✓' : formatMoney(gap);

        html += `
          <tr>
            <td data-label="Dealer Name" style="font-weight: 500;">${dealer.dealerName}</td>
            <td data-label="Secondary Sales" style="font-weight: 600; color: #8b5cf6;">
              ${formatMoney(sales)}
            </td>
            <td data-label="Collection" style="color: #10b981;">
              ${formatMoney(collection)}
            </td>
            <td data-label="Gap" class="${gapClass}">
              ${gapDisplay}
            </td>
            <td data-label="Completion" class="${completionClass}">
              ${completion.toFixed(1)}%
            </td>
          </tr>
        `;
      });

      // Calculate totals
      const totals = data.reduce((acc, dealer) => {
        acc.sales += dealer.monthlySales || 0;
        acc.collection += dealer.monthCollection || 0;
        return acc;
      }, { sales: 0, collection: 0 });

      const totalGap = totals.sales - totals.collection;
      const totalCompletion = totals.sales > 0 ? (totals.collection / totals.sales * 100) : 0;
      const totalGapClass = totalGap <= 0 ? 'gap-positive' : 'gap-negative';
      const totalCompletionClass = totalCompletion >= 100 ? 'completion-high' :
                                 totalCompletion >= 50 ? 'completion-medium' : 'completion-low';
      const totalGapDisplay = totalGap <= 0 ? '✓' : formatMoney(totalGap);

      html += `
            </tbody>
            <tfoot style="background-color: #f1f5f9; font-weight: bold;">
              <tr>
                <td data-label="Dealer Name">TOTAL</td>
                <td data-label="Secondary Sales" style="color: #8b5cf6;">
                  ${formatMoney(totals.sales)}
                </td>
                <td data-label="Collection" style="color: #10b981;">
                  ${formatMoney(totals.collection)}
                </td>
                <td data-label="Gap" class="${totalGapClass}">
                  ${totalGapDisplay}
                </td>
                <td data-label="Completion" class="${totalCompletionClass}">
                  ${totalCompletion.toFixed(1)}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;

      setCollectionMarkup(content, html);
    }

    function backToTSMList() {
      const container = document.getElementById('tsm-summary-container');
      const dealerContainer = document.getElementById('dealer-details-container');

      container.style.display = 'block';
      dealerContainer.classList.add('hidden');
    }

    // --- ASM REPORT FUNCTIONS ---
    function initASMReport() {
      // Set current month as default
      const now = new Date();
      const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
      const monthFilter = document.getElementById('asm-month-filter');
      if (monthFilter) {
        monthFilter.value = currentMonth;
      }
    }

    function loadASMReport() {
      const selectedMonth = document.getElementById('asm-month-filter').value;

      if (!selectedMonth) {
        showToast('Please select a month');
        return;
      }

      toggleLoader(true);
      collectionRequest("getASMMonthlyReport", [selectedMonth]).then(data => {
          toggleLoader(false);
          renderRSMSummary(data, selectedMonth);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading ASM report: ' + error.message);
        });
    }

    function renderRSMSummary(data, month) {
      const container = document.getElementById('rsm-summary-container');
      const tsmDetails = document.getElementById('tsm-details-container');
      const dealerDetails = document.getElementById('asm-dealer-details-container');

      // Hide TSM and dealer details, show RSM list
      tsmDetails.classList.add('hidden');
      dealerDetails.classList.add('hidden');
      container.style.display = 'block';

      if (!data || data.length === 0) {
        setCollectionMarkup(container, `
          <div class="empty-state">
            <i>📭</i>
            <h4>No Data Found</h4>
            <p class="text-sm">No RSM data found for ${month}</p>
            <p class="text-sm" style="margin-top: 8px;">Make sure:</p>
            <ul style="text-align: left; font-size: 0.75rem; color: #6b7280; margin: 8px 0; padding-left: 20px;">
              <li>You are logged in as ASM</li>
              <li>RSMs are assigned to your ASM ID in Hierarchy sheet</li>
              <li>Selected month has transaction data in Data sheet</li>
            </ul>
          </div>
        `);
        return;
      }

      let html = `
        <div class="summary-card" style="margin-bottom: 16px;">
          <h5 style="margin: 0 0 8px 0;">Month: ${month}</h5>
          <div style="display: flex; justify-content: space-between; font-size: 12px; color: #6b7280;">
            <span>Total RSM: ${data.length}</span>
            <span>Click "View TSMs" to see TSM-wise details</span>
          </div>
        </div>

        <div class="table-scroll">
          <table class="comparison-table">
            <thead>
              <tr>
                <th>RSM ID</th>
                <th>TSMs</th>
                <th>Dealers</th>
                <th>Monthly Sales</th>
                <th>Monthly Projection</th>
                <th>Monthly Collection</th>
                <th>Gap (Sales - Collection)</th>
                <th>Completion %</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
      `;

      data.forEach(rsm => {
        const gap = rsm.gap !== undefined ? rsm.gap : (rsm.monthlySales - rsm.monthCollection);
        const completion = rsm.completion !== undefined ? rsm.completion :
                          (rsm.monthlySales > 0 ? (rsm.monthCollection / rsm.monthlySales * 100) : 0);
        const completionClass = getCompletionClass(completion);
        const gapClass = gap <= 0 ? 'gap-positive' : 'gap-negative';
        const gapDisplay = gap <= 0 ? '✓' : formatMoney(gap);

        html += `
          <tr>
            <td data-label="RSM ID" style="font-weight: 600;">${rsm.rsmName}</td>
            <td data-label="TSMs">${rsm.tsmCount}</td>
            <td data-label="Dealers">${rsm.dealerCount}</td>
            <td data-label="Monthly Sales" style="font-weight: 600; color: #8b5cf6;">${formatMoney(rsm.monthlySales)}</td>
            <td data-label="Monthly Projection">${formatMoney(rsm.monthProjection)}</td>
            <td data-label="Monthly Collection">${formatMoney(rsm.monthCollection)}</td>
            <td data-label="Gap" class="${gapClass}">${gapDisplay}</td>
            <td data-label="Completion" class="${completionClass}">${completion.toFixed(1)}%</td>
            <td data-label="Action">
              <button data-collection-action="asm-territories" data-rsm="${collectionAttribute(rsm.rsmId)}" data-month="${collectionAttribute(month)}" data-label="${collectionAttribute(rsm.rsmName)}"
                      style="padding: 4px 8px; font-size: 12px; background: var(--primary); color: white; border: none; border-radius: 4px; cursor: pointer;">
                View TSMs
              </button>
            </td>
          </tr>
        `;
      });

      // Add totals row
      const totals = data.reduce((acc, rsm) => {
        acc.sales += rsm.monthlySales || 0;
        acc.projection += rsm.monthProjection || 0;
        acc.collection += rsm.monthCollection || 0;
        acc.tsms += rsm.tsmCount || 0;
        acc.dealers += rsm.dealerCount || 0;
        return acc;
      }, { sales: 0, projection: 0, collection: 0, tsms: 0, dealers: 0 });

      const totalGap = totals.sales - totals.collection;
      const totalCompletion = totals.sales > 0 ? (totals.collection / totals.sales * 100) : 0;
      const totalGapClass = totalGap <= 0 ? 'gap-positive' : 'gap-negative';
      const totalGapDisplay = totalGap <= 0 ? '✓' : formatMoney(totalGap);

      html += `
            </tbody>
            <tfoot style="background-color: #f8fafc; font-weight: bold;">
              <tr>
                <td data-label="RSM ID">TOTAL</td>
                <td data-label="TSMs">${totals.tsms}</td>
                <td data-label="Dealers">${totals.dealers}</td>
                <td data-label="Monthly Sales" style="color: #8b5cf6;">${formatMoney(totals.sales)}</td>
                <td data-label="Monthly Projection">${formatMoney(totals.projection)}</td>
                <td data-label="Monthly Collection">${formatMoney(totals.collection)}</td>
                <td data-label="Gap" class="${totalGapClass}">${totalGapDisplay}</td>
                <td data-label="Completion" class="${getCompletionClass(totalCompletion)}">${totalCompletion.toFixed(1)}%</td>
                <td data-label="Action"></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="summary-card" style="margin-top: 16px;">
          <h5 style="margin: 0 0 12px 0;">Summary Statistics</h5>
          <div style="display: flex; gap: 20px; flex-wrap: wrap;">
            <div style="flex: 1; min-width: 120px;">
              <div style="font-size: 0.75rem; color: #6b7280; margin-bottom: 4px;">Total Sales Target</div>
              <div style="font-size: 1.25rem; font-weight: 700; color: #8b5cf6;">${formatMoney(totals.sales)}</div>
            </div>
            <div style="flex: 1; min-width: 120px;">
              <div style="font-size: 0.75rem; color: #6b7280; margin-bottom: 4px;">Total Collection</div>
              <div style="font-size: 1.25rem; font-weight: 700; color: #10b981;">${formatMoney(totals.collection)}</div>
            </div>
            <div style="flex: 1; min-width: 120px;">
              <div style="font-size: 0.75rem; color: #6b7280; margin-bottom: 4px;">Total Gap</div>
              <div style="font-size: 1.25rem; font-weight: 700;" class="${totalGapClass}">${totalGapDisplay}</div>
            </div>
            <div style="flex: 1; min-width: 120px;">
              <div style="font-size: 0.75rem; color: #6b7280; margin-bottom: 4px;">Overall Completion</div>
              <div style="font-size: 1.25rem; font-weight: 700;" class="${getCompletionClass(totalCompletion)}">
                ${totalCompletion.toFixed(1)}%
              </div>
            </div>
          </div>
        </div>
      `;

      setCollectionMarkup(container, html);
    }

    function viewRSMTSMs(rsmId, month, rsmName) {
      toggleLoader(true);
      collectionRequest("getRSMTSMReport", [rsmId, month]).then(data => {
          toggleLoader(false);
          renderTSMDetailsASM(data, rsmId, month, rsmName);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading TSM details: ' + error.message);
        });
    }

    function renderTSMDetailsASM(data, rsmId, month, rsmName) {
      const container = document.getElementById('rsm-summary-container');
      const tsmContainer = document.getElementById('tsm-details-container');
      const title = document.getElementById('tsm-details-title');
      const content = document.getElementById('tsm-details-content');

      // Hide RSM list, show TSM details
      container.style.display = 'none';
      tsmContainer.classList.remove('hidden');

      title.innerText = `${rsmName} - TSM-wise Performance (${month})`;

      if (!data || data.length === 0) {
        setCollectionMarkup(content, `
          <div class="empty-state">
            <i>📭</i>
            <h4>No TSM Data Found</h4>
            <p class="text-sm">No TSM data found for this RSM</p>
          </div>
        `);
        return;
      }

      let html = `
        <div class="summary-card" style="margin-bottom: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div style="font-weight: 600;">RSM: ${rsmName}</div>
              <div style="font-size: 12px; color: #6b7280;">Month: ${month}</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 12px; color: #6b7280;">Total TSMs: ${data.length}</div>
            </div>
          </div>
        </div>

        <div class="table-scroll">
          <table class="comparison-table">
            <thead>
              <tr>
                <th>TSM ID</th>
                <th>Dealers</th>
                <th>Monthly Sales</th>
                <th>Projection</th>
                <th>Collection</th>
                <th>Gap</th>
                <th>Completion %</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
      `;

      data.forEach(tsm => {
        const gap = tsm.gap !== undefined ? tsm.gap : (tsm.monthlySales - tsm.monthCollection);
        const completion = tsm.completion !== undefined ? tsm.completion :
                          (tsm.monthlySales > 0 ? (tsm.monthCollection / tsm.monthlySales * 100) : 0);
        const completionClass = getCompletionClass(completion);
        const gapClass = gap <= 0 ? 'gap-positive' : 'gap-negative';
        const gapDisplay = gap <= 0 ? '✓' : formatMoney(gap);

        html += `
          <tr>
            <td data-label="TSM ID" style="font-weight: 600;">${tsm.tsmName}</td>
            <td data-label="Dealers">${tsm.dealerCount}</td>
            <td data-label="Monthly Sales" style="font-weight: 600; color: #8b5cf6;">
              ${formatMoney(tsm.monthlySales)}
            </td>
            <td data-label="Projection">
              ${formatMoney(tsm.monthProjection)}
            </td>
            <td data-label="Collection" style="color: #10b981;">
              ${formatMoney(tsm.monthCollection)}
            </td>
            <td data-label="Gap" class="${gapClass}">
              ${gapDisplay}
            </td>
            <td data-label="Completion" class="${completionClass}">
              ${completion.toFixed(1)}%
            </td>
            <td data-label="Action">
              <button data-collection-action="asm-dealers" data-rsm="${collectionAttribute(rsmId)}" data-tsm="${collectionAttribute(tsm.tsmId)}" data-month="${collectionAttribute(month)}" data-label="${collectionAttribute(tsm.tsmName)}"
                      style="padding: 4px 8px; font-size: 12px; background: var(--primary); color: white; border: none; border-radius: 4px; cursor: pointer;">
                View Dealers
              </button>
            </td>
          </tr>
        `;
      });

      // Calculate totals
      const totals = data.reduce((acc, tsm) => {
        acc.sales += tsm.monthlySales || 0;
        acc.projection += tsm.monthProjection || 0;
        acc.collection += tsm.monthCollection || 0;
        acc.dealers += tsm.dealerCount || 0;
        return acc;
      }, { sales: 0, projection: 0, collection: 0, dealers: 0 });

      const totalGap = totals.sales - totals.collection;
      const totalCompletion = totals.sales > 0 ? (totals.collection / totals.sales * 100) : 0;
      const totalGapClass = totalGap <= 0 ? 'gap-positive' : 'gap-negative';
      const totalCompletionClass = getCompletionClass(totalCompletion);
      const totalGapDisplay = totalGap <= 0 ? '✓' : formatMoney(totalGap);

      html += `
            </tbody>
            <tfoot style="background-color: #f1f5f9; font-weight: bold;">
              <tr>
                <td data-label="TSM ID">TOTAL</td>
                <td data-label="Dealers">${totals.dealers}</td>
                <td data-label="Monthly Sales" style="color: #8b5cf6;">
                  ${formatMoney(totals.sales)}
                </td>
                <td data-label="Projection">
                  ${formatMoney(totals.projection)}
                </td>
                <td data-label="Collection" style="color: #10b981;">
                  ${formatMoney(totals.collection)}
                </td>
                <td data-label="Gap" class="${totalGapClass}">
                  ${totalGapDisplay}
                </td>
                <td data-label="Completion" class="${totalCompletionClass}">
                  ${totalCompletion.toFixed(1)}%
                </td>
                <td data-label="Action"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;

      setCollectionMarkup(content, html);
    }

    function viewTSMDealersASM(rsmId, tsmId, month, tsmName) {
      toggleLoader(true);
      collectionRequest("getASMTSMDealersReport", [rsmId, tsmId, month]).then(data => {
          toggleLoader(false);
          renderDealerDetailsASM(data, rsmId, tsmId, month, tsmName);
        }).catch(error => {
          toggleLoader(false);
          showToast('Error loading dealer details: ' + error.message);
        });
    }

    function renderDealerDetailsASM(data, rsmId, tsmId, month, tsmName) {
      const tsmContainer = document.getElementById('tsm-details-container');
      const dealerContainer = document.getElementById('asm-dealer-details-container');
      const title = document.getElementById('asm-dealer-details-title');
      const content = document.getElementById('asm-dealer-details-content');

      // Hide TSM list, show dealer details
      tsmContainer.classList.add('hidden');
      dealerContainer.classList.remove('hidden');

      title.innerText = `${tsmName} - Dealer-wise Performance (${month})`;

      if (!data || data.length === 0) {
        setCollectionMarkup(content, `
          <div class="empty-state">
            <i>📭</i>
            <h4>No Dealer Data Found</h4>
            <p class="text-sm">No dealer data found for this TSM</p>
          </div>
        `);
        return;
      }

      let html = `
        <div class="summary-card" style="margin-bottom: 16px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div style="font-weight: 600;">TSM: ${tsmName}</div>
              <div style="font-size: 12px; color: #6b7280;">Month: ${month}</div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 12px; color: #6b7280;">Total Dealers: ${data.length}</div>
            </div>
          </div>
        </div>

        <div class="table-scroll">
          <table class="comparison-table">
            <thead>
              <tr>
                <th>Dealer Name</th>
                <th>Secondary Sales</th>
                <th>Collection</th>
                <th>Gap (Sales - Collection)</th>
                <th>Completion %</th>
              </tr>
            </thead>
            <tbody>
      `;

      data.forEach(dealer => {
        const sales = dealer.monthlySales || 0;
        const collection = dealer.monthCollection || 0;
        const gap = sales - collection;
        const completion = dealer.completionRate || (sales > 0 ? (collection / sales * 100) : 0);
        const completionClass = completion >= 100 ? 'completion-high' :
                              completion >= 50 ? 'completion-medium' : 'completion-low';
        const gapClass = gap <= 0 ? 'gap-positive' : 'gap-negative';
        const gapDisplay = gap <= 0 ? '✓' : formatMoney(gap);

        html += `
          <tr>
            <td data-label="Dealer Name" style="font-weight: 500;">${dealer.dealerName}</td>
            <td data-label="Secondary Sales" style="font-weight: 600; color: #8b5cf6;">
              ${formatMoney(sales)}
            </td>
            <td data-label="Collection" style="color: #10b981;">
              ${formatMoney(collection)}
            </td>
            <td data-label="Gap" class="${gapClass}">
              ${gapDisplay}
            </td>
            <td data-label="Completion" class="${completionClass}">
              ${completion.toFixed(1)}%
            </td>
          </tr>
        `;
      });

      // Calculate totals
      const totals = data.reduce((acc, dealer) => {
        acc.sales += dealer.monthlySales || 0;
        acc.collection += dealer.monthCollection || 0;
        return acc;
      }, { sales: 0, collection: 0 });

      const totalGap = totals.sales - totals.collection;
      const totalCompletion = totals.sales > 0 ? (totals.collection / totals.sales * 100) : 0;
      const totalGapClass = totalGap <= 0 ? 'gap-positive' : 'gap-negative';
      const totalCompletionClass = totalCompletion >= 100 ? 'completion-high' :
                                 totalCompletion >= 50 ? 'completion-medium' : 'completion-low';
      const totalGapDisplay = totalGap <= 0 ? '✓' : formatMoney(totalGap);

      html += `
            </tbody>
            <tfoot style="background-color: #f1f5f9; font-weight: bold;">
              <tr>
                <td data-label="Dealer Name">TOTAL</td>
                <td data-label="Secondary Sales" style="color: #8b5cf6;">
                  ${formatMoney(totals.sales)}
                </td>
                <td data-label="Collection" style="color: #10b981;">
                  ${formatMoney(totals.collection)}
                </td>
                <td data-label="Gap" class="${totalGapClass}">
                  ${totalGapDisplay}
                </td>
                <td data-label="Completion" class="${totalCompletionClass}">
                  ${totalCompletion.toFixed(1)}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;

      setCollectionMarkup(content, html);
    }

    function backToRSMList() {
      const container = document.getElementById('rsm-summary-container');
      const tsmContainer = document.getElementById('tsm-details-container');
      const dealerContainer = document.getElementById('asm-dealer-details-container');

      container.style.display = 'block';
      tsmContainer.classList.add('hidden');
      dealerContainer.classList.add('hidden');
    }

    function backToTSMListASM() {
      const tsmContainer = document.getElementById('tsm-details-container');
      const dealerContainer = document.getElementById('asm-dealer-details-container');

      tsmContainer.classList.remove('hidden');
      dealerContainer.classList.add('hidden');
    }

    // --- UTILITY FUNCTIONS ---
    function toggleLoader(show) {
      const loader = document.getElementById('loader');
      const submitting = entrySubmitState.Projection || entrySubmitState.Collection;
      loader.classList.toggle('background-loading', Boolean(currentUser) && !submitting);
      loader.classList.toggle('hidden', !show && !submitting);
    }

    function showToast(msg) {
      const t = document.getElementById('toast');
      t.innerText = msg;
      t.style.opacity = 1;
      setTimeout(() => t.style.opacity = 0, 3000);
    }

    function formatMoney(n) {
      if (isNaN(n) || n === null) return '0';
      return '৳' + parseFloat(n).toLocaleString('en-IN');
    }

    function getDhakaDateString(dateObj = new Date()) {
      return new Date(dateObj).toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
    }

    // --- EVENT LISTENERS ---
    document.getElementById('login-pass').addEventListener('keypress', function(e) {
      if (e.key === 'Enter') handleLogin();
    });

    document.addEventListener('DOMContentLoaded', function() {
      // Set max date to today for date filter
      const today = new Date().toISOString().split('T')[0];
      ['fromDateFilter', 'toDateFilter'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.max = today;
      });
    });

document.querySelector('[data-portal-click="0"]').addEventListener("click", function () { handleLogin(); });
document.querySelector('[data-portal-click="1"]').addEventListener("click", function () { nav('home'); });
document.querySelector('[data-portal-click="2"]').addEventListener("click", function () { nav('proj'); });
document.querySelector('[data-portal-click="3"]').addEventListener("click", function () { nav('coll'); });
document.querySelector('[data-portal-click="4"]').addEventListener("click", function () { nav('comparison'); });
document.querySelector('[data-portal-click="5"]').addEventListener("click", function () { nav('report'); });
document.querySelector('[data-portal-click="6"]').addEventListener("click", function () { nav('rsm-report'); });
document.querySelector('[data-portal-click="7"]').addEventListener("click", function () { nav('asm-report'); });
document.querySelector('[data-portal-click="8"]').addEventListener("click", function () { nav('bank-report'); });
document.querySelector('[data-portal-click="9"]').addEventListener("click", function () { logout(); });
document.querySelector('[data-portal-click="10"]').addEventListener("click", function () { setTSOMonitorDateShortcut('today'); });
document.querySelector('[data-portal-click="11"]').addEventListener("click", function () { setTSOMonitorDateShortcut('yesterday'); });
document.querySelector('[data-portal-click="12"]').addEventListener("click", function () { setTSOMonitorView('pending'); });
document.querySelector('[data-portal-change="13"]').addEventListener("change", function () { setTSOMonitorView('summary', true); loadTSOSubmissionMonitor(); });
document.querySelector('[data-portal-change="14"]').addEventListener("change", function () { renderTSOSubmissionMonitor(currentTSOMonitorData); });
document.querySelector('[data-portal-input="15"]').addEventListener("input", function () { renderTSOSubmissionMonitor(currentTSOMonitorData); });
document.querySelector('[data-portal-click="16"]').addEventListener("click", function () { handleSubmit('Projection'); });
document.querySelector('[data-portal-change="17"]').addEventListener("change", function () { handleCollectionDateChange(); });
document.querySelector('[data-portal-click="18"]').addEventListener("click", function () { handleSubmit('Collection'); });
document.querySelector('[data-portal-click="19"]').addEventListener("click", function () { applyReportFilters(); });
document.querySelector('[data-portal-click="20"]').addEventListener("click", function () { resetReportFilters(); });
document.querySelector('[data-portal-change="21"]').addEventListener("change", function () { handleBankReportFilterTypeChange(); });
document.querySelector('[data-portal-click="22"]').addEventListener("click", function () { applyBankReportFilters(); });
document.querySelector('[data-portal-click="23"]').addEventListener("click", function () { loadRSMReport(); });
document.querySelector('[data-portal-click="24"]').addEventListener("click", function () { backToTSMList(); });
document.querySelector('[data-portal-click="25"]').addEventListener("click", function () { loadASMReport(); });
document.querySelector('[data-portal-click="26"]').addEventListener("click", function () { backToRSMList(); });
document.querySelector('[data-portal-click="27"]').addEventListener("click", function () { backToTSMListASM(); });
document.getElementById('app-view').addEventListener('click', event => {
  const action = event.target.closest('[data-collection-action]');
  if (!action) return;
  const { collectionAction, key, bank, tsm, rsm, month, label } = action.dataset;
  switch (collectionAction) {
    case 'expand': expandView(key); break;
    case 'bank': viewBankDetails(bank); break;
    case 'all-banks': loadBankReport(null, getBankReportFilterOptions()); break;
    case 'rsm-dealers': viewTSMDealers(tsm, month, label); break;
    case 'asm-territories': viewRSMTSMs(rsm, month, label); break;
    case 'asm-dealers': viewTSMDealersASM(rsm, tsm, month, label); break;
  }
});
