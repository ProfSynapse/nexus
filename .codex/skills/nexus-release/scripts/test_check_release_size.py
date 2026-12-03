"""The pre-tag readiness gate must enforce the same raw 5 MB boundary as CI."""
import json
from pathlib import Path
import tempfile
import unittest

from check_release_ready import Report, check_release_size, find_repo_root


class ReleaseSizeTests(unittest.TestCase):
    def test_raw_byte_boundary_and_missing_artifacts(self):
        source = find_repo_root(Path(__file__).resolve().parent)
        self.assertIsNotNone(source)
        policy = json.loads((source / "scripts/release-size-budget.json").read_text())
        with tempfile.TemporaryDirectory(prefix="nexus-release-size-") as temp:
            root = Path(temp)
            (root / "scripts").mkdir()
            (root / "scripts/release-size-budget.json").write_text(json.dumps(policy))
            for name in policy["assets"]:
                (root / name).write_bytes(b"fixture")
            for size, errors in [(4_999_999, 0), (5_000_000, 0), (5_000_001, 1), (0, 1)]:
                with self.subTest(size=size):
                    with (root / "main.js").open("r+b") as file:
                        file.truncate(size)
                    report = Report()
                    check_release_size(root, report)
                    self.assertEqual(len(report.errors), errors)
            (root / "main.js").unlink()
            report = Report()
            check_release_size(root, report)
            self.assertEqual(len(report.errors), 1)


if __name__ == "__main__":
    unittest.main()
