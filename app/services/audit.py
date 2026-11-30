import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from app.core.config import get_settings

settings = get_settings()

def init_db() -> None:
    Path(settings.audit_db_path).parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(settings.audit_db_path)
    con.execute(
        """CREATE TABLE IF NOT EXISTS query_audit (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at TEXT NOT NULL,
            question TEXT NOT NULL,
            source_used TEXT NOT NULL,
            trace_json TEXT NOT NULL,
            duration_ms INTEGER
        )"""
    )
    columns = {row[1] for row in con.execute("PRAGMA table_info(query_audit)")}
    if "duration_ms" not in columns:
        con.execute("ALTER TABLE query_audit ADD COLUMN duration_ms INTEGER")
    con.commit()
    con.close()


def get_audit_summary() -> dict:
    con = sqlite3.connect(settings.audit_db_path)
    con.row_factory = sqlite3.Row
    try:
        rows = con.execute(
            """SELECT created_at, source_used, trace_json, duration_ms
            FROM query_audit ORDER BY id DESC LIMIT 10"""
        ).fetchall()
        total = con.execute("SELECT COUNT(*) FROM query_audit").fetchone()[0]
        average_duration = con.execute(
            "SELECT AVG(duration_ms) FROM query_audit WHERE duration_ms IS NOT NULL"
        ).fetchone()[0]
    finally:
        con.close()

    recent = []
    for row in rows:
        trace = json.loads(row["trace_json"])
        recent.append(
            {
                "created_at": row["created_at"],
                "source": row["source_used"],
                "steps": len(trace),
                "duration_ms": row["duration_ms"],
            }
        )
    return {
        "total_queries": total,
        "latest_at": recent[0]["created_at"] if recent else None,
        "average_duration_ms": round(average_duration) if average_duration is not None else None,
        "recent": recent,
    }


def write_audit(
    question: str,
    source_used: str,
    trace: list[str],
    duration_ms: int | None = None,
) -> None:
    con = sqlite3.connect(settings.audit_db_path)
    try:
        con.execute(
            """INSERT INTO query_audit
            (created_at, question, source_used, trace_json, duration_ms)
            VALUES (?, ?, ?, ?, ?)""",
            (
                datetime.now(timezone.utc).isoformat(),
                question,
                source_used,
                json.dumps(trace),
                duration_ms,
            ),
        )
        con.commit()
    finally:
        con.close()