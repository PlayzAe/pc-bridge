"""Small unit checks that need no running bridge. Run: python tests/test_units.py"""
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "files"))
import gateway as g  # noqa: E402

fails = 0


def check(name, ok):
    global fails
    fails += not ok
    print("PASS" if ok else "FAIL", name)


root = Path(tempfile.mkdtemp())
key = root / "page-token.txt"

# The dashboard key survives a restart, so a refreshed dashboard tab keeps working.
first = g.page_token(key)
check("a new key is long enough", len(first) >= 40)
check("the key is saved", key.read_text("ascii").strip() == first)
check("a restart keeps the same key", g.page_token(key) == first)

# A damaged or too short file gets a fresh key instead of a weak one.
key.write_text("short", "ascii")
second = g.page_token(key)
check("a short saved key is replaced", second != "short" and len(second) >= 40)
key.write_text("not a key at all !!!" * 3, "ascii")
check("a garbled saved key is replaced", g.page_token(key) not in ("", "not a key at all !!!" * 3))

# A folder it can't write to still gives a working key for this run.
check("an unwritable place still gives a key", len(g.page_token(root / "missing" / "x.txt")) >= 40)

check("version compare", g._semver("1.3.10") > g._semver("1.3.2") and g._semver("v2.0") > g._semver("1.9.9") and not g._semver("1.3.1") > g._semver("1.3.1"))
print("FAILED", fails) if fails else print("ALL UNIT TESTS PASSED")
sys.exit(1 if fails else 0)
