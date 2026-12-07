# PTC Admin Dashboard

This standalone Apps Script serves the Admin dashboard after a server-side sign-in. The regular GitHub Pages roster login stays on its existing endpoint.

## Configuration

Copy the manifest and source files into a separate Apps Script project. Its owner must have read access to the configured Drive folder and spreadsheets. Set these Script Properties in that project.

| Property | Value |
| --- | --- |
| `ADMIN_WORKBOOK_ID` | The owner-only workbook with the Admins tab |
| `WORKING_WORKBOOK_ID` | The workbook containing the Universal Links tab |
| `MONTHLY_PARENT_FOLDER_ID` | The folder containing the monthly report folders |

Use the separately supplied private configuration file. Keep workbook IDs and folder IDs in script properties.

The Admins tab uses ID, Name, Designation, and Password in columns A through D. Enter passwords as plain text in the private sheet. The script checks that the Admins workbook has exactly one Drive permission, its owner, before checking credentials. Sign-in failures return no report data.

A monthly folder is selected by the year and month in its name. Within that folder, exact filenames and Google file types distinguish the North and South spreadsheets and the two RSM report formats. If there are duplicate matches, that link is omitted. The Admin dashboard reads the six-column Hierarchy tab in the working workbook for the roster, roles, parents, areas, and Sales links. The background sync maintains that tab. See ../../sync/README.md for the sync integration.

If the separately hosted Admin page is configured, set `ADMIN_DASHBOARD_URL` in the root GitHub Pages `index.html` to its Apps Script web app URL to display the Admin sign-in link.
