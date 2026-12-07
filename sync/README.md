# Dashboard hierarchy sync

Call `sync_hierarchy` from the existing Sheet4 sync once its normal copy succeeds. Import it from the adjacent `hierarchy.py` module on the same schedule. It accepts the existing authorized Google Sheets v4 service and the three workbook IDs from the job's private configuration.

```python
from hierarchy import sync_hierarchy

hierarchy_rows = sync_hierarchy(
    sheets_service,
    contact_workbook_id,
    sales_workbook_id,
    working_workbook_id,
    seed=initial_report_mapping,
)
```

The initial mapping is only used when no previous Hierarchy exists. It belongs in the sync job's private configuration. Subsequent runs retain links from the previous tab. The Admin dashboard reads the flat Hierarchy tab without loading either source roster.

The position match first keeps unchanged employees in the same role, area and parent position. It then carries a link forward when exactly one former employee in a position group is replaced by exactly one new employee. Parent replacements are resolved from the top down. If the same group has multiple plausible replacements for linked positions, the sync stops before writing. A durable slot identifier is needed to distinguish simultaneous replacements or preserve a vacant position across sync runs.

The job reads only names and IDs from the relevant Employee data columns and uses the ASM summaries in Sales Data to assign regions. It updates only the Hierarchy tab in a single Sheets batch. It skips the write when the normalized rows did not change.
