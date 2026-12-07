"""Build and publish the flat dashboard hierarchy during the existing Sheet4 sync."""

from collections import defaultdict

HEADER = ["ID", "Name", "Role", "Area", "ParentID", "SheetID"]
ROLES = ("ASM", "RSM", "TSO", "SR")


def cell(row, i):
    return str(row[i]).strip() if i < len(row) and row[i] is not None else ""


def key(value):
    return "".join(character for character in value.upper() if character.isalpha())


def employee_id(value):
    return value if value and value.isascii() and value.isdecimal() else ""


def sales_regions(rows):
    asms, areas, pending = {}, {}, set()
    for row in rows:
        person_id = employee_id(cell(row, 0))
        role = key(cell(row, 5))
        if not person_id:
            continue
        if role in {"RSM", "TSO", "TSM"}:
            pending.add(person_id)
        elif role == "ASM":
            area_marker = key(cell(row, 3))
            if area_marker not in {"NORTHAREA", "SOUTHAREA"}:
                raise ValueError("Unrecognized area on an ASM summary row")
            area = area_marker.removesuffix("AREA").title()
            if area in asms or person_id in {person[0] for person in asms.values()}:
                raise ValueError("Duplicate ASM area or ID")
            asms[area] = [person_id, cell(row, 1), role, area, "", ""]
            for member in pending:
                if member in areas and areas[member] != area:
                    raise ValueError("A master roster ID occurs in both ASM areas")
                areas[member] = area
            pending.clear()
    if set(asms) != {"North", "South"}:
        raise ValueError("Expected a North and South ASM summary")
    return asms, areas


def current_people(contacts, sales):
    expected = ["RSMID", "RSMNAME", "TSOID", "TSONAME", "SRID", "SRNAME"]
    if not contacts or [key(cell(contacts[0], i)) for i in range(6)] != expected:
        raise ValueError("Employee data headers do not match")
    asms, master_areas = sales_regions(sales)
    people = {person[0]: person for person in asms.values()}
    parents = defaultdict(set)
    for row in contacts[1:]:
        ids = [employee_id(cell(row, i)) for i in (0, 2, 4)]
        for i, role in enumerate(ROLES[1:]):
            person_id = ids[i]
            if not person_id:
                continue
            name = cell(row, i * 2 + 1)
            if person_id in people and people[person_id][2] != role:
                raise ValueError("An employee ID is assigned to multiple roles")
            person = people.setdefault(person_id, [person_id, name, role, "", "", ""])
            person[1] = person[1] or name
            if i and ids[i - 1]:
                parents[person_id].add(ids[i - 1])

    for role in ROLES[1:]:
        for person in (p for p in people.values() if p[2] == role):
            person_id = person[0]
            if role == "RSM":
                area = master_areas.get(person_id)
                if not area:
                    signals = {master_areas[tso] for tso, candidates in parents.items()
                               if person_id in candidates and tso in master_areas
                               and people[tso][2] == "TSO"}
                    if len(signals) == 1:
                        area = signals.pop()
                if not area:
                    raise ValueError("Cannot assign an RSM to North or South")
                person[3:5] = area, asms[area][0]
            else:
                candidates = parents[person_id]
                if len(candidates) != 1:
                    raise ValueError(f"A {role} is missing a unique parent")
                parent = people[next(iter(candidates))]
                if parent[2] != ROLES[ROLES.index(role) - 1]:
                    raise ValueError("Hierarchy has an invalid parent role")
                person[3:5] = parent[3], parent[0]
    if any(not person[1] for person in people.values()):
        raise ValueError("A roster record is missing a name")
    return people


def carry_reports(people, previous):
    old = {}
    for row in previous:
        record = [cell(row, i) for i in range(6)]
        if not record[0] or record[0] in old or record[2] not in ROLES or record[3] not in {"North", "South"}:
            raise ValueError("Previous hierarchy has invalid or duplicate rows")
        old[record[0]] = record
    protected = set()
    for person in old.values():
        if not person[5]:
            continue
        ancestor = person
        while ancestor and ancestor[0] not in protected:
            protected.add(ancestor[0])
            ancestor = old.get(ancestor[4])

    parent_successors = {"": ""}
    for role in ROLES:
        old_positions, new_positions = defaultdict(list), defaultdict(list)
        retained = set()
        for person in (p for p in people.values() if p[2] == role):
            before = old.get(person[0])
            if before and before[2:4] == person[2:4] and parent_successors.get(before[4]) == person[4]:
                person[5] = before[5]
                parent_successors[person[0]] = person[0]
                retained.add(person[0])
            elif person[0] not in old:
                new_positions[(person[4], person[3])].append(person)
        for before in (p for p in old.values() if p[2] == role and p[0] not in retained):
            if before[4] in parent_successors:
                old_positions[(parent_successors[before[4]], before[3])].append(before)

        for position, new_group in new_positions.items():
            old_group = old_positions[position]
            if len(old_group) == len(new_group) == 1 and old_group[0][0] not in people:
                previous_person, successor = old_group[0], new_group[0]
                successor[5] = previous_person[5]
                parent_successors[previous_person[0]] = successor[0]
            elif any(person[0] in protected for person in old_group):
                raise ValueError(f"Ambiguous {role} replacement in {position[1]}; hierarchy was not changed")


def build_hierarchy(contacts, sales, previous=(), seed=None):
    people = current_people(contacts, sales)
    if previous:
        if list(previous[0]) != HEADER:
            raise ValueError("Existing Hierarchy header does not match")
        carry_reports(people, previous[1:])
    else:
        for person_id, report_id in (seed or {}).items():
            if person_id in people:
                people[person_id][5] = report_id

    return [HEADER] + sorted(people.values(), key=lambda p: (p[3], ROLES.index(p[2]), p[4], int(p[0])))


def write_requests(tabs, rows, previous_row_count=0):
    tab = next((s["properties"] for s in tabs if s["properties"]["title"] == "Hierarchy"), None)
    requests = []
    if tab is None:
        sheet_id = max((s["properties"]["sheetId"] for s in tabs), default=0) + 1
        grid_rows = max(1000, len(rows))
        requests.append({"addSheet": {"properties": {
            "sheetId": sheet_id, "title": "Hierarchy",
            "gridProperties": {"rowCount": grid_rows, "columnCount": 6, "frozenRowCount": 1},
        }}})
        requests.append({"updateDimensionProperties": {
            "range": {"sheetId": sheet_id, "dimension": "COLUMNS", "startIndex": 0, "endIndex": 6},
            "properties": {"pixelSize": 150}, "fields": "pixelSize",
        }})
        for index, width in ((1, 265), (5, 380)):
            requests.append({"updateDimensionProperties": {
                "range": {"sheetId": sheet_id, "dimension": "COLUMNS", "startIndex": index, "endIndex": index + 1},
                "properties": {"pixelSize": width}, "fields": "pixelSize",
            }})
    else:
        sheet_id = tab["sheetId"]
        existing = tab["gridProperties"]["rowCount"]
        grid_rows = max(existing, len(rows))
        if grid_rows > existing:
            requests.append({"appendDimension": {
                "sheetId": sheet_id, "dimension": "ROWS", "length": grid_rows - existing,
            }})

    requests.append({"updateCells": {
        "range": {"sheetId": sheet_id, "startRowIndex": 0, "endRowIndex": len(rows),
                  "startColumnIndex": 0, "endColumnIndex": 6},
        "rows": [{"values": [{"userEnteredValue": {"stringValue": value}} for value in row]} for row in rows],
        "fields": "userEnteredValue",
    }})
    if previous_row_count > len(rows):
        requests.append({"repeatCell": {
            "range": {"sheetId": sheet_id, "startRowIndex": len(rows), "endRowIndex": previous_row_count,
                      "startColumnIndex": 0, "endColumnIndex": 6},
            "cell": {}, "fields": "userEnteredValue",
        }})
    if tab is None:
        requests.append({"repeatCell": {
            "range": {"sheetId": sheet_id, "startRowIndex": 0, "endRowIndex": 1,
                      "startColumnIndex": 0, "endColumnIndex": 6},
            "cell": {"userEnteredFormat": {"backgroundColor": {"red": .12, "green": .24, "blue": .39},
                                          "textFormat": {"bold": True, "foregroundColor": {"red": 1, "green": 1, "blue": 1}}}},
            "fields": "userEnteredFormat(backgroundColor,textFormat)",
        }})
    return requests


def sync_hierarchy(sheets, contact_workbook_id, sales_workbook_id, working_workbook_id, seed=None):
    """Call once per existing cron run using its authorized Sheets v4 service."""
    if working_workbook_id in {contact_workbook_id, sales_workbook_id}:
        raise ValueError("Hierarchy destination must be the separate working workbook")
    api = sheets.spreadsheets()

    def values(workbook_id, ranges):
        result = api.values().batchGet(
            spreadsheetId=workbook_id, ranges=ranges, valueRenderOption="FORMATTED_VALUE"
        ).execute()
        return [item.get("values", []) for item in result["valueRanges"]]

    tabs = api.get(spreadsheetId=working_workbook_id, fields="sheets(properties)").execute()["sheets"]
    exists = any(tab["properties"]["title"] == "Hierarchy" for tab in tabs)
    previous = values(working_workbook_id, ["'Hierarchy'!A:F"])[0] if exists else []
    previous = [[cell(row, i) for i in range(6)] for row in previous]
    sources = values(contact_workbook_id, ["'Employee data'!A:B", "'Employee data'!D:E", "'Employee data'!G:H"])
    contacts = [
        [cell(group[i], col) if i < len(group) else "" for group in sources for col in range(2)]
        for i in range(max(map(len, sources)))
    ]
    sales = values(sales_workbook_id, ["'Sales Data'!A:F"])[0]
    rebuilt = build_hierarchy(contacts, sales, previous, seed)
    if rebuilt != previous:
        api.batchUpdate(spreadsheetId=working_workbook_id, body={"requests": write_requests(tabs, rebuilt, len(previous))}).execute()
    return len(rebuilt) - 1
