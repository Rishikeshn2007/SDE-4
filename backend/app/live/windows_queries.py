"""Local Windows queries used by the desktop assistant."""

import json
import os
import sqlite3
import subprocess
from contextlib import closing
from datetime import date, datetime, time, timedelta
from pathlib import Path


def _working_sets():
    import psutil

    for process in psutil.process_iter(["name", "memory_info"]):
        memory = process.info["memory_info"]
        if memory is not None and process.pid != 0:
            yield memory.rss, process.pid, process.info["name"] or "Unknown"


def highest_memory_process() -> str:
    largest = max(_working_sets(), default=None)
    if largest is None:
        return "Windows did not return any readable process memory counters."
    size, pid, name = largest
    return f"{name} (PID {pid}) has the largest measured working set: {size / 2**20:,.1f} MiB."


def program_memory(app: str, names: list[str]) -> str:
    targets = {name.casefold().removesuffix(".exe") for name in names}
    sizes = [size for size, _, exe in _working_sets()
             if exe.casefold().removesuffix(".exe") in targets]
    if not sizes:
        return f"I couldn't find a running {app} process with a readable memory counter."
    count = len(sizes)
    amount = f"{sum(sizes) / 2**20:,.1f} MiB"
    if count == 1:
        return f"{app} has a working set of {amount} in one process."
    return (f"{app} has a combined working set of {amount} across {count} processes. "
            "This includes shared pages, which can be counted more than once.")


def downloads_on(day: date) -> str:
    # Chromium stores completion times as microseconds since 1601 UTC.
    epoch_offset = 11644473600
    bounds = [
        int(datetime.combine(d, time.min).timestamp() + epoch_offset) * 1_000_000
        for d in (day, day + timedelta(days=1))
    ]
    local = Path(os.environ["LOCALAPPDATA"])
    records = []
    checked = []
    skipped = False
    for browser, relative in (
        ("Edge", "Microsoft/Edge/User Data"),
        ("Chrome", "Google/Chrome/User Data"),
        ("Brave", "BraveSoftware/Brave-Browser/User Data"),
    ):
        for db in (local / relative).glob("*/History"):
            try:
                with closing(
                    sqlite3.connect(db.as_uri() + "?mode=ro", uri=True, timeout=0.25)
                ) as conn:
                    rows = conn.execute(
                        "SELECT end_time, target_path FROM downloads "
                        "WHERE state=1 AND end_time>=? AND end_time<? AND target_path!='' "
                        "ORDER BY end_time DESC LIMIT 51",
                        bounds,
                    ).fetchall()
            except (sqlite3.Error, OSError):
                skipped = True
                continue
            checked.append(browser)
            records.extend((stamp, path, browser) for stamp, path in rows)
    if records:
        records.sort(reverse=True)
        lines = [f"Completed downloads recorded for {day:%d %b %Y}:"]
        for _, path, browser in records[:50]:
            lines.append(f"• {path} ({browser})")
        if len(records) > 50:
            lines.append("Showing the 50 most recent entries.")
        if skipped:
            lines.append("Some browser histories could not be read.")
        return "\n".join(lines)

    # Filesystem creation time can include files copied here by hand.
    script = """
    $ErrorActionPreference = 'Stop'
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $folder = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path
    $start = [datetime]::ParseExact($env:ALEXA_DOWNLOAD_DAY,'yyyy-MM-dd',[cultureinfo]::InvariantCulture)
    $files = Get-ChildItem -LiteralPath $folder -File | Where-Object {
      $_.CreationTime -ge $start -and $_.CreationTime -lt $start.AddDays(1) -and
      $_.Extension -notin '.crdownload','.part','.download'
    } | Sort-Object CreationTime -Descending | Select-Object -First 51 -ExpandProperty Name
    ConvertTo-Json -Compress -InputObject @($files | Where-Object { $_ })
    """
    prefix = (
        (
            f"No completed downloads were recorded for {day:%d %b %Y} in "
            + ", ".join(dict.fromkeys(checked))
            + ". "
        )
        if checked
        else ""
    )
    try:
        result = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
            env={**os.environ, "ALEXA_DOWNLOAD_DAY": day.isoformat()},
            capture_output=True,
            encoding="utf-8",
            timeout=12,
            check=True,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        names = json.loads(result.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        return prefix + "I couldn't verify files in your Downloads folder."
    if not names:
        return (
            prefix
            + f"No files currently in Downloads were created there on {day:%d %b %Y}."
        )
    lines = [
        prefix
        + f"Files currently in Downloads created there on {day:%d %b %Y} (includes copies):",
        *names[:50],
    ]
    if len(names) > 50:
        lines.append("Showing the 50 most recent files.")
    return "\n".join(lines)
