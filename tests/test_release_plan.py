import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("release_plan", Path(__file__).resolve().parents[1] / "scripts/release-plan.py")
rp = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(rp)


class ReleasePlanTest(unittest.TestCase):
    def test_classification(self):
        self.assertEqual(rp.classify(["public/css/client-v3.css"]), "visual")
        self.assertEqual(rp.classify(["public/js/client-v3.js"]), "functional")
        self.assertEqual(rp.classify(["migrations/0073_test.sql"]), "structural")
        self.assertEqual(rp.classify(["src/lib/v3-cart.js"]), "structural")
        self.assertEqual(rp.classify([".github/workflows/v3-verify.yml"]), "structural")

    def test_fingerprint_ignores_only_release_comment(self):
        previous = Path.cwd()
        with tempfile.TemporaryDirectory() as d:
            try:
                os.chdir(d)
                subprocess.run(["git", "init", "-q"], check=True)
                subprocess.run(["git", "config", "user.email", "test@example.invalid"], check=True)
                subprocess.run(["git", "config", "user.name", "Release Test"], check=True)
                workflow = Path(rp.WORKFLOW)
                workflow.parent.mkdir(parents=True)
                workflow.write_text("name: Publish\njobs: {}\n")
                Path("client.js").write_text("const a=1;")
                def commit():
                    subprocess.run(["git", "add", "."], check=True)
                    subprocess.run(["git", "commit", "-qm", "test"], check=True)
                commit()
                before = rp.fingerprint()
                workflow.write_text("# Release marker for deployment\nname: Publish\njobs: {}\n")
                commit()
                self.assertEqual(before, rp.fingerprint())
                workflow.write_text("# Release marker for deployment\nname: Publish\njobs: {deploy: {}}\n")
                commit()
                self.assertNotEqual(before, rp.fingerprint())
                workflow.write_text("name: Publish\njobs: {}\n")
                Path("client.js").write_text("const a=2;")
                commit()
                self.assertNotEqual(before, rp.fingerprint())
            finally:
                os.chdir(previous)

    def test_structural_reuses_only_verified_receipt(self):
        for proof, force, expected in [(123, "false", "true"), (None, "false", "false"), (123, "true", "false")]:
            with tempfile.TemporaryDirectory() as d:
                old = Path.cwd()
                try:
                    os.chdir(d)
                    with patch.object(rp, "published_base", return_value="base"), patch.object(rp, "git", side_effect=[b"src/lib/cart.js\\0", b""]), patch.object(rp, "validated_receipt", return_value=proof) as receipt, patch.object(rp, "output") as out, patch.dict(os.environ, {"FORCE_FULL": force, "GITHUB_STEP_SUMMARY": str(Path(d)/"summary")}, clear=False):
                        rp.plan()
                        self.assertEqual(out.call_args.kwargs["scope"], "structural")
                        self.assertEqual(out.call_args.kwargs["reuse"], expected)
                        if force == "true":
                            receipt.assert_not_called()
                finally:
                    os.chdir(old)

    def run_pending(self, listing, new, env):
        previous = Path.cwd()
        with tempfile.TemporaryDirectory() as d:
            try:
                os.chdir(d)
                Path("migrations").mkdir()
                for filename in ["0073_test.sql", "0027_retired_flow_drive_cleanup.sql"]:
                    (Path("migrations") / filename).touch()
                Path(".release-new-migrations.json").write_text(json.dumps(new))
                orig_read = Path.read_text
                def read(p, *a, **kw):
                    if str(p) == "/tmp/libri-migrations-list.txt":
                        return listing
                    return orig_read(p, *a, **kw)
                with patch.object(Path, "read_text", read), patch.object(rp, "output") as out, patch.dict(os.environ, env, clear=False):
                    rp.pending()
                    return out.call_args.kwargs
            finally:
                os.chdir(previous)

    def test_no_pending(self):
        self.assertEqual(self.run_pending("No migrations to apply!", [], {}),
                         {"pending": "false", "cleanup": "false"})

    def test_new_pending_only(self):
        env = {"GITHUB_EVENT_NAME": "push", "PREFLIGHT": "false", "COMMIT_MESSAGE": ""}
        self.assertEqual(self.run_pending("0073_test.sql", ["0073_test.sql"], env)["pending"], "true")
        with self.assertRaises(SystemExit):
            self.run_pending("0073_test.sql", [], env)
        with self.assertRaises(SystemExit):
            self.run_pending("unexpected result", [], env)
        with self.assertRaises(SystemExit):
            self.run_pending("0027_retired_flow_drive_cleanup.sql", ["0027_retired_flow_drive_cleanup.sql"], env)

    def test_preflight_and_manual(self):
        self.assertEqual(self.run_pending("0073_test.sql", [], {"PREFLIGHT": "true"})["pending"], "true")
        with self.assertRaises(SystemExit):
            self.run_pending("0073_test.sql", [], {"GITHUB_EVENT_NAME": "workflow_dispatch", "PREFLIGHT": "false", "APPLY_MIGRATIONS": "false"})
        self.assertEqual(self.run_pending("0073_test.sql", [], {"GITHUB_EVENT_NAME": "workflow_dispatch", "PREFLIGHT": "false", "APPLY_MIGRATIONS": "true"})["pending"], "true")


if __name__ == "__main__":
    unittest.main()
