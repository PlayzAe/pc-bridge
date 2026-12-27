"""What each AI on this PC has used. The gateway serves it at http://127.0.0.1:<port + 1>/usage, so an AI
can look up its own numbers instead of asking the user. Only counts: no prompts, no file names.

Run it alone with: python usage.py
"""
import contextlib
import json
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path

SPANS = {"last 5 hours": 5 * 3600, "last 24 hours": 24 * 3600, "last 7 days": 7 * 24 * 3600}
WEEK = SPANS["last 7 days"]
NOTE = "These are tokens and actions already used. What is left is only shown where the tool writes it down itself, so don't guess a percentage."


def lines(folder, words, now):
    """Parsed lines holding one of the words, from .jsonl files touched in the last week."""
    for path in Path(folder).rglob("*.jsonl"):
        with contextlib.suppress(OSError):
            if now - path.stat().st_mtime > WEEK:
                continue
            with path.open(encoding="utf-8", errors="replace") as f:
                for line in f:
                    if words in line:  # far cheaper than parsing every line
                        with contextlib.suppress(ValueError):
                            yield json.loads(line)


def stamp(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()


def claude_code(home, now):
    """[(when, model, new input, from cache, output)]. A reply is logged several times while it streams; the last one counts."""
    replies = {}
    for d in lines(home / ".claude/projects", '"usage"', now):
        with contextlib.suppress(KeyError, TypeError, ValueError, AttributeError):
            m, u = d["message"], d["message"]["usage"]
            replies[m["id"]] = (stamp(d["timestamp"]), m.get("model", ""), u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0), u.get("cache_read_input_tokens", 0), u.get("output_tokens", 0))
    return list(replies.values())


def codex(home, now):
    """The same list, and the plan's own meter, which Codex writes into its log."""
    used, meter, newest = [], [], 0
    for d in lines(home / ".codex/sessions", '"token_count"', now):
        with contextlib.suppress(KeyError, TypeError, ValueError, AttributeError):
            when, p = stamp(d["timestamp"]), d["payload"]
            u = (p.get("info") or {}).get("last_token_usage")
            if u:
                cached = u.get("cached_input_tokens", 0)
                used.append((when, "", u.get("input_tokens", 0) - cached, cached, u.get("output_tokens", 0)))
            limits = p.get("rate_limits")
            if limits and when > newest:
                newest = when
                meter = [f"{limits[k]['window_minutes'] / 60:g}-hour limit: {limits[k]['used_percent']:g}% used, as of {datetime.fromtimestamp(when):%Y-%m-%d %H:%M}" for k in ("primary", "secondary") if limits.get(k)]
    return used, meter


def tokens(name, used, now, extra=()):
    out = [f"## {name}"]
    for span, seconds in SPANS.items():
        rows = [r for r in used if now - r[0] <= seconds]
        new, cached, written = (sum(r[i] for r in rows) for i in (2, 3, 4))
        out.append(f"- {span}: {new + written:,} tokens ({new:,} read, {written:,} written), plus {cached:,} from cache, in {len(rows)} replies")
    return out + [f"- {e}" for e in extra]


def bridge(log, now, sent=None, only=None):
    """Actions through PC Bridge, for AIs whose website or app keeps no log here."""
    rows = defaultdict(list)
    for path in (log.with_name("activity.old.log"), log):
        with contextlib.suppress(OSError):
            for line in path.read_text("utf-8", "replace").splitlines():
                with contextlib.suppress(ValueError, KeyError):
                    d = json.loads(line)
                    rows[d["ai"]].append((time.mktime(time.strptime(d["time"], "%Y-%m-%d %H:%M:%S")), d["tool"], d["ran"]))
    out = []
    for ai in [only] if only else sorted(rows):
        out.append(f"## {ai}, through PC Bridge")
        for span, seconds in SPANS.items():
            r = [x for x in rows[ai] if now - x[0] <= seconds]
            out.append(f"- {span}: {len(r)} actions, {sum(not x[2] for x in r)} refused, {sum(x[1] in ('Screenshot', 'Snapshot') for x in r)} looks at the screen")
        chars, images = (sent or {}).get(ai, (0, 0))
        if chars or images:
            out.append(f"- since the bridge started: about {chars // 4:,} tokens of results and {images} pictures were sent into the chat")
        out.append("- the chat itself is not counted here, and free websites don't publish their limits")
    return out


def report(home, log, sent=None, only=None):
    """only: the name of one AI connected through the bridge, which then sees just itself."""
    now = time.time()
    out = [f"# {'Your usage, ' + only if only else 'AI usage on this PC'}. {datetime.now():%Y-%m-%d %H:%M}", NOTE, ""]
    if not only:
        out.append("Find your own name.")
        used = claude_code(home, now)
        if used:
            out += tokens("Claude Code", used, now)
        used, meter = codex(home, now)
        if used or meter:
            out += tokens("Codex", used, now, meter)
    return "\n".join(out + bridge(log, now, sent, only)) + "\n"


if __name__ == "__main__":
    print(report(Path.home(), Path(__file__).with_name("activity.log")))
