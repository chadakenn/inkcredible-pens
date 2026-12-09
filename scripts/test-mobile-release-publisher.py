import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("publisher", Path(__file__).with_name("publish-mobile-release.py"))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


class PublisherTests(unittest.TestCase):
    def bundle(self, root, code=7, name="0.4.3", data=b"signed-test-apk"):
        sha = hashlib.sha256(data).hexdigest()
        manifest = dict(versionCode=code, versionName=name, sha256=sha, sizeBytes=len(data), notes="Test")
        root.mkdir(exist_ok=True)
        (root / f"inkcredible-{code}-{sha}.apk").write_bytes(data)
        (root / "latest.json").write_text(json.dumps(manifest))
        return manifest

    def test_publish_and_reject_bad_updates(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            dest, bundle = root / "dest", root / "bundle"
            dest.mkdir()
            m = self.bundle(bundle)
            self.assertTrue(p.publish_bundle(bundle, dest, (7, "0.4.3"), os.getgid()))
            self.assertEqual(json.loads((dest / "latest.json").read_text()), m)
            self.assertFalse(p.publish_bundle(bundle, dest, (7, "0.4.3"), os.getgid()))
            self.bundle(bundle, 7, "0.4.3", b"different")
            with self.assertRaises(ValueError):
                p.publish_bundle(bundle, dest, (7, "0.4.3"), os.getgid())
            self.bundle(bundle, 6, "0.4.2")
            with self.assertRaises(ValueError):
                p.publish_bundle(bundle, dest, (6, "0.4.2"), os.getgid())
            newer = self.bundle(bundle, 8, "0.4.4")
            with self.assertRaises(ValueError):
                p.publish_bundle(bundle, dest, (9, "0.4.5"), os.getgid())
            (bundle / f"inkcredible-8-{newer['sha256']}.apk").write_bytes(b"tampered")
            with self.assertRaises(ValueError):
                p.publish_bundle(bundle, dest, (8, "0.4.4"), os.getgid())
            self.assertEqual(json.loads((dest / "latest.json").read_text()), m)
            self.bundle(bundle, 8, "0.4.4")
            self.assertTrue(p.publish_bundle(bundle, dest, (8, "0.4.4"), os.getgid()))
            self.assertEqual(json.loads((dest / "latest.json").read_text())["versionCode"], 8)

    def test_trusted_source(self):
        run = dict(id=1, conclusion="success", status="completed", head_branch="main",
                   event="workflow_dispatch", path=p.WORKFLOW, head_repository={"full_name": p.REPO},
                   head_sha="a"*40)
        self.assertTrue(p.trusted_run(run))
        self.assertFalse(p.trusted_run(dict(run, head_branch="feature")))
        self.assertFalse(p.trusted_run(dict(run, conclusion="failure")))
        self.assertFalse(p.trusted_run(dict(run, head_repository={"full_name": "other/repo"})))
        self.assertEqual(p.version_from_gradle('versionCode = 7; versionName = "0.4.3"'), (7, "0.4.3"))


if __name__ == "__main__":
    unittest.main()
