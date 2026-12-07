function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('PTC Admin Dashboard')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Only this authenticated RPC returns dashboard data.
function loadAdminDashboard(employeeId, password) {
  const id = String(employeeId ?? '').trim();
  if (!/^\d{1,20}$/.test(id) || typeof password !== 'string' || password.length > 256) {
    return { error: 'INVALID_LOGIN' };
  }

  try {
    const props = PropertiesService.getScriptProperties();
    const adminsId = requiredProperty_(props, 'ADMIN_WORKBOOK_ID');
    const access = Drive.Permissions.list(adminsId, { fields: 'nextPageToken,permissions(type,role)' });
    const [owner] = access.permissions || [];
    if (access.nextPageToken || access.permissions?.length !== 1 ||
        owner?.type !== 'user' || owner?.role !== 'owner') {
      return { error: 'UNAVAILABLE' };
    }

    const rows = sheetValues_(adminsId, "'Admins'!A1:C");
    if (JSON.stringify(rows[0]?.map(key_)) !== JSON.stringify(['ID', 'NAME', 'DESIGNATION'])) {
      return { error: 'UNAVAILABLE' };
    }
    const matches = [];
    rows.slice(1).forEach((row, i) => {
      if (String(row[0] ?? '').trim() === id) matches.push({ row, number: i + 2 });
    });
    if (matches.length !== 1 || key_(matches[0].row[2]) !== 'ADMIN') {
      return { error: 'INVALID_LOGIN' };
    }

    if (!allowAdminAttempt_(props, id)) return { error: 'TRY_LATER' };
    const admin = matches[0];
    const configured = sheetValues_(adminsId, "'Admins'!D" + admin.number)[0]?.[0];
    if (typeof configured !== 'string' || !configured.trim()) return { error: 'PASSWORD_NOT_SET' };
    if (!password || !passwordMatches_(password, configured)) return { error: 'INVALID_LOGIN' };

    return { dashboard: adminData_(props, { id, name: String(admin.row[1] ?? '') }) };
  } catch {
    return { error: 'UNAVAILABLE' };
  }
}

function allowAdminAttempt_(props, id) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return false;
  try {
    const key = 'ADMIN_LOGIN_ATTEMPTS_' + id;
    const now = Date.now();
    const previous = JSON.parse(props.getProperty(key) || 'null');
    const windowMs = 10 * 60 * 1000;
    const attempt = previous && now - previous.start < windowMs ? previous : { start: now, count: 0 };
    if (attempt.count >= 8) return false;
    attempt.count++;
    props.setProperty(key, JSON.stringify(attempt));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function passwordMatches_(supplied, configured) {
  const a = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, supplied, Utilities.Charset.UTF_8);
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, configured, Utilities.Charset.UTF_8);
  return a.reduce((difference, byte, i) => difference | (byte ^ b[i]), 0) === 0;
}

function adminData_(props, admin) {
  const workId = requiredProperty_(props, 'WORKING_WORKBOOK_ID');
  const monthly = monthlyReports_(requiredProperty_(props, 'MONTHLY_PARENT_FOLDER_ID'));
  const sections = hierarchySections_(sheetValues_(workId, "'Hierarchy'!A:F"));
  for (const section of sections) {
    if (!section.manager) continue;
    const ownReport = monthly?.links.find(link => link.kind === section.region);
    section.manager.reportUrl = ownReport?.url || section.manager.reportUrl;
  }

  return {
    admin,
    sections,
    monthly,
    universalLinks: universalLinks_(workId)
  };
}

function hierarchySections_(rows) {
  const expected = ['ID', 'NAME', 'ROLE', 'AREA', 'PARENTID', 'SHEETID'];
  if (JSON.stringify(rows[0]?.map(key_)) !== JSON.stringify(expected)) {
    throw new Error('Hierarchy headers missing');
  }
  const people = new Map();
  for (const row of rows.slice(1)) {
    const [id, name, role, region, parentId = '', sheetId = ''] = row;
    if (!id || !name || people.has(id) || !['North', 'South'].includes(region)
        || !['ASM', 'RSM', 'TSO', 'SR'].includes(role)) {
      throw new Error('Invalid hierarchy row');
    }
    const reportUrl = /^[\w-]{20,}$/.test(sheetId)
      ? 'https://docs.google.com/spreadsheets/d/' + sheetId + '/edit'
      : '';
    people.set(id, { id, name, role, region, parentId, reportUrl });
  }

  return ['North', 'South'].map(region => {
    const group = Array.from(people.values()).filter(person => person.region === region);
    const managers = group.filter(person => person.role === 'ASM');
    if (managers.length !== 1 || managers[0].parentId) throw new Error('Expected one ASM per area');
    const parentRoles = { RSM: 'ASM', TSO: 'RSM', SR: 'TSO' };
    const staff = group.filter(person => person.role !== 'ASM');
    for (const person of staff) {
      const parent = people.get(person.parentId);
      if (parent?.role !== parentRoles[person.role] || parent?.region !== region) {
        throw new Error('Invalid hierarchy parent');
      }
    }
    return { region, manager: managers[0], people: staff };
  });
}

function monthKey_(name) {
  const months = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  const match = /^([A-Za-z]+)'(\d{2})$/.exec(String(name).trim());
  if (!match) return -1;
  const month = months.indexOf(match[1]);
  return month < 0 ? -1 : Number(match[2]) * 12 + month;
}

function monthlyReports_(parentId) {
  const folders = DriveApp.getFolderById(parentId).getFolders();
  let latest = null;
  let key = -1;
  let ambiguous = false;
  while (folders.hasNext()) {
    const candidate = folders.next();
    const candidateKey = monthKey_(candidate.getName());
    if (candidateKey < 0 || candidateKey < key) continue;
    if (candidateKey === key) {
      ambiguous = true;
      continue;
    }
    latest = candidate;
    key = candidateKey;
    ambiguous = false;
  }
  if (!latest || ambiguous) return null;

  const month = latest.getName().trim();
  const specs = [
    ['North', 'ASM Sales North', MimeType.GOOGLE_SHEETS, 'ASM Sales North'],
    ['South', 'ASM Sales South', MimeType.GOOGLE_SHEETS, 'ASM Sales South'],
    ['rsm-sheet', 'RSM Report', MimeType.GOOGLE_SHEETS, 'RSM Report Sheet'],
    ['rsm-form', 'RSM Report', MimeType.GOOGLE_FORMS, 'RSM Report Form']
  ];
  const links = [];
  for (const [kind, fileName, mime, name] of specs) {
    const files = latest.getFilesByName(fileName + ' (' + month + ')');
    const matches = [];
    while (files.hasNext()) {
      const file = files.next();
      if (file.getMimeType() === mime) matches.push(file);
    }
    if (matches.length === 1) links.push({ kind, name, url: matches[0].getUrl() });
  }
  return { month, links };
}

function universalLinks_(workId) {
  const result = Sheets.Spreadsheets.get(workId, {
    ranges: ["'Universal Links'!A2:B"],
    fields: 'sheets(data(rowData(values(formattedValue,hyperlink))))'
  });
  const rows = result.sheets?.[0]?.data?.[0]?.rowData || [];
  return rows.flatMap(row => {
    const [label, link] = row.values || [];
    const name = String(label?.formattedValue ?? '').trim();
    const url = String(link?.hyperlink || link?.formattedValue || '').trim();
    return name && /^https:\/\/[^\s]+$/i.test(url) ? [{ name, url }] : [];
  });
}

function sheetValues_(spreadsheetId, range) {
  return Sheets.Spreadsheets.Values.get(spreadsheetId, range, { valueRenderOption: 'FORMATTED_VALUE' }).values || [];
}

function key_(value) {
  return String(value ?? '').replace(/[^a-z]/gi, '').toUpperCase();
}

function requiredProperty_(props, name) {
  const value = props.getProperty(name);
  if (!value) throw new Error('Missing script property ' + name);
  return value;
}
