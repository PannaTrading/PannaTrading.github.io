# PTC Admin Dashboard

This standalone Apps Script serves the Admin dashboard after a server-side sign-in. The regular GitHub Pages roster login stays on its existing endpoint.

## Configuration

Copy the manifest and source files into a separate Apps Script project. Its owner must have read access to the configured Drive folder and spreadsheets. Set these Script Properties in that project.

| Property | Value |
| --- | --- |
| `ADMIN_WORKBOOK_ID` | The owner-only workbook with the Admins tab |
| `SALES_WORKBOOK_ID` | The workbook containing the Sales Data tab |
| `WORKING_WORKBOOK_ID` | The workbook containing the Universal Links tab |
| `MONTHLY_PARENT_FOLDER_ID` | The folder containing the monthly report folders |
| `SALES_REPORT_SHEET_IDS` | A JSON object mapping employee IDs to Sales Team Portal spreadsheet IDs |

Use the separately supplied private configuration file. The workbook IDs, folders, and report mapping belong in script properties.

The Admins tab uses ID, Name, Designation, and Password in columns A through D. Enter passwords as plain text in the private sheet. The script checks that the Admins workbook has exactly one Drive permission, its owner, before checking credentials. Sign-in failures return no report data.

A monthly folder is selected by the year and month in its name. Within that folder, exact filenames and Google file types distinguish the North and South spreadsheets and the two RSM report formats. If there are duplicate matches, that link is omitted. The Sales Data roster is divided at ASM summary rows and uses employee IDs to resolve sales links.

If the separately hosted Admin page is configured, set `ADMIN_DASHBOARD_URL` in the root GitHub Pages `index.html` to its Apps Script web app URL to display the Admin sign-in link.
