#!/usr/bin/env python3
"""Offline positive/negative controls for the read-only original-archive host verifier."""
from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
import pathlib
import sys
import tempfile
import unittest
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
TOOLS = HERE.parent
SPEC = importlib.util.spec_from_file_location("r15b_host_review", HERE / "r15b_business_host_check.py")
mod = importlib.util.module_from_spec(SPEC)
sys.modules["r15b_host_review"] = mod
SPEC.loader.exec_module(mod)


def sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def dump(obj: object) -> bytes:
    return (json.dumps(obj, indent=2) + "\n").encode("utf-8")


def snapshot(phase: str, at: str) -> dict:
    return {
        "schema": "r15wsb1-isolation/1", "id": "1" * 32, "phase": phase, "capturedAtUtc": at, "ok": True, "reasons": [], "errors": [],
        "guestIdentity": {"isWdag": True, "profileIsWdag": True, "tokenMatchesWdag": True, "osVersion": "10.0.26100", "osRevision": 1234},
        "net": [{"type": "Loopback", "state": "Up", "v4Index": 7, "v6Index": 8, "nonLoopbackUnicastCount": 0, "gatewayCount": 0, "dns": []}],
        "routes": [{"family": "IPv4", "ifIndex": 7, "isLoopbackIf": True, "isLocalNextHop": True, "prefix": "127.0.0.0/8"}, {"family": "IPv6", "ifIndex": 8, "isLoopbackIf": True, "isLocalNextHop": True, "prefix": "::1/128"}],
        "dns": {"dotnetAddresses": [], "systemAddresses": [], "sourcesMatch": True, "classification": "none", "hasRouteToSiteLocalTrio": False, "externalRegistryCount": 0, "dotnetReadOk": True, "systemReadOk": True, "registryReadOk": True, "dotnetRecords": [{"interfaceIndex": 7, "interfaceType": "Loopback", "state": "Up", "addresses": []}], "systemRecords": [{"interfaceIndex": 7, "addresses": []}], "registryRecords": []},
        "activeNonLoopbackIps": 0, "nonLoopbackLinks": 0, "adapterUpCount": 0, "forwardingCount": 0, "tunnels": {"tunnelInterfaceCount": 0},
        "proxy": {"envProxyCount": 0, "userProxyEnabled": False, "userAutoConfigUrl": False, "winhttpExitCode": 0, "winhttpDirect": True},
    }


def stop(label: str) -> dict:
    return {"label": label, "stopped": True, "graceful": True, "forcedKill": False, "exitCode": 0, "mechanism": "stdin-eof-graceful", "aliveAfter": False}


class Fixture:
    def __init__(self, root: pathlib.Path):
        self.root = root
        self.tmp = root / "inputs"
        self.tmp.mkdir()
        run_id = "1" * 32
        captured = "2026-12-24T10:00:00.0000000Z"
        self.meta = {"schema": "r15b-run-meta/1", "runId": run_id, "challenge": "2" * 32, "mode": "r15b-notifier", "expectedDshVersion": "0.3.0-rc.5", "createdUtc": captured, "hashes": {
            "probeLibSha256": sha((TOOLS / "guest/probe-lib.ps1").read_bytes()), "bootstrapSha256": sha((TOOLS / "guest/r15b-bootstrap.ps1").read_bytes()), "runtimeZipSha256": "a" * 64, "kitZipSha256": "b" * 64, "outerEvidenceSha256": "", "isolationEvidenceSha256": "c" * 64, "pinnedTgzSha256": mod.PINNED_TGZ_SHA256}}
        self.xml = self.make_xml()
        self.runtime_bytes = b"fixture-original-runtime-transfer-bytes"
        self.kit_zip = b"fixture-original-staged-kit-zip-bytes"
        self.kit_manifest = (mod.PINNED_TGZ_SHA256 + " *artifacts/wingsky-1-dsh-notifier-0.2.13.tgz\n").encode("utf-8")
        self.manifest = {"schema": "r15wsb1-runtime-manifest/2", "zipSha256": sha(self.runtime_bytes), "zipBytes": len(self.runtime_bytes), "expectedVersions": {"dsh": "0.3.0-rc.5"}}
        manifest_sha, config_sha = sha(dump(self.manifest)), sha(self.xml)
        observed_ms = int(mod._dt.datetime.fromisoformat(captured.replace("Z", "+00:00")).timestamp() * 1000)
        self.meta["hashes"].update({"configXmlSha256": config_sha, "runtimeZipSha256": sha(self.runtime_bytes), "runtimeZipBytes": len(self.runtime_bytes), "runtimeManifestSha256": manifest_sha, "kitZipSha256": sha(self.kit_zip), "kitManifestSha256": sha(self.kit_manifest)})
        raw_facts = {"wsbXml": {"sha256": config_sha, "bytes": len(self.xml), "rereadSha256": config_sha, "rereadUtf8": self.xml.decode("utf-8"), "source": "physical-host:re-read-staged-sandbox.wsb-and-archive-copy", "networking": "Disable", "configuredMappedFolders": [{"hostFolder": "C:\\stage\\in", "sandboxFolder": "C:\\WSBInput", "readOnly": "true"}, {"hostFolder": "C:\\stage\\out", "sandboxFolder": "C:\\WSBOutput", "readOnly": "false"}]}, "derivation": "actual staged XML bytes plus actual host process snapshot", "observationScope": {"configuredFromActualXml": ["Networking", "MappedFolders", "LogonCommand", "MemoryInMB"], "actualHostObserved": ["processSnapshot", "launcher"], "guestNetworkMeasurement": "guest live probe only"}, "launcher": {"path": "C:\\Windows\\System32\\WindowsSandbox.exe", "exists": True, "sha256": "d" * 64}, "processSnapshot": {"source": "physical-host:CIM-Win32_Process", "exitCode": 0, "entries": [{"pid": 100, "name": "explorer.exe"}, {"pid": 200, "name": "powershell.exe"}]}}
        outer = {"schema": "r15-outer-wsb/2", "environmentId": run_id, "runId": run_id, "challenge": "2" * 32, "mode": "r15b-notifier", "phase": "pre-launch-physical-host", "source": "physical-host:r15b-sandbox.py", "capturedAt": captured, "observedAtMs": observed_ms, "configSha256": config_sha, "configuredNetworking": "Disable", "attachedNicCount": 0, "hostOnlyOrSharedNatEnabled": False, "hostToGuestNetworkDisabled": True, "topLevelPolicyFieldsAreConfiguredAssertionsNotMeasured": True, "actualGuestNetworkObservedByPhysicalHost": False, "expectedDshVersion": "0.3.0-rc.5", "pinnedTgzSha256": mod.PINNED_TGZ_SHA256, "rawFacts": raw_facts}
        self.outer_raw = dump(outer)
        self.meta["hashes"]["outerEvidenceSha256"] = sha(self.outer_raw)
        self.host = {"schema": "r15b-host/2", "schemaMetaRun": "r15b-run-meta/1", "runId": run_id, "challenge": "2" * 32, "mode": "r15b-notifier", "expectedDshVersion": "0.3.0-rc.5", "pinnedTgzSha256": mod.PINNED_TGZ_SHA256, "configSha256": config_sha, "outerEvidenceSha256": sha(self.outer_raw), "outerCaptureSha256": sha(self.outer_raw), "runtimeZipSha256": sha(self.runtime_bytes), "runtimeZipBytes": len(self.runtime_bytes), "runtimeManifestSha256": manifest_sha, "kitZipSha256": sha(self.kit_zip), "kitManifestSha256": sha(self.kit_manifest), "probeLibSha256": self.meta["hashes"]["probeLibSha256"], "bootstrapSha256": self.meta["hashes"]["bootstrapSha256"], "isolationEvidenceSha256": "c" * 64, "memoryMB": 8192, "startedUtc": captured, "endedUtc": "2026-12-24T10:00:07.0000000Z", "bootSeconds": 3.5, "elapsedToResultSeconds": 6.2, "elapsedTotalSeconds": 7.1, "timedOut": False, "lateResultObserved": False, "launcherPid": 4321, "launcherExitCode": 0, "clientPidsAfterWait": [], "inputUnchanged": True, "automaticCleanup": True, "cleanupStatus": "auto-cleaned", "scratchCleanup": {"cleaned": True, "reason": "ok"}, "scratchDir": None, "guestOk": True, "guestOutputHashes": {}, "resultsZip": None}
        self.files = {"run-meta.json": dump(self.meta), "runtime-manifest.json": dump(self.manifest), "config.xml": self.xml, "outer-isolation-evidence.json": self.outer_raw, "network-initial.json": dump(snapshot("initial", "2026-12-24T10:00:01.0000000Z")), "network-final.json": dump(snapshot("final", "2026-12-24T10:00:05.0000000Z")), "started.json": dump({"schema": "r15b-started/1", "id": run_id, "challenge": "2" * 32, "mode": "r15b-notifier", "startedUtc": "2026-12-24T10:00:00.5000000Z", "guestUser": "WDAGUtilityAccount"})}
        self.files["network-initial.json"] = dump({**snapshot("initial", "2026-12-24T10:00:01.0000000Z"), "challenge": "2" * 32})
        self.files["network-final.json"] = dump({**snapshot("final", "2026-12-24T10:00:05.0000000Z"), "challenge": "2" * 32})
        self.bundle = self.bundle_files()
        self.bundle["evidence/outer-isolation-evidence.json"] = self.outer_raw
        self.files.update(self.bundle)
        self.state = {"launched": False}
        self.zip_raw = self.make_zip(self.bundle)
        self.result = {"schema": "r15b-guest-result/1", "id": run_id, "challenge": "2" * 32, "mode": "r15b-notifier", "startedUtc": "2026-12-24T10:00:00.5000000Z", "endedUtc": "2026-12-24T10:00:06.0000000Z", "ok": True, "verifyResultsExitCode": 0, "guestLocalVerificationOk": True, "guestLocalVerificationExit": 0, "resultsZipSha256": sha(self.zip_raw), "resultsZipBytes": len(self.zip_raw), "outerEvidenceSha256": sha(self.outer_raw)}
        self.files["result.json"] = dump(self.result)
        self.files["r15b-results.zip"] = self.zip_raw
        self.host["guestOutputHashes"] = {name: {"sha256": sha(self.files[name]), "bytes": len(self.files[name]), "observedBy": "physical-host:post-pickup-rehash"} for name in ("started.json", "result.json", "r15b-results.zip")}
        self.host["resultsZip"] = {"file": "r15b-results.zip", "sha256": sha(self.zip_raw), "bytes": len(self.zip_raw), "observedBy": "physical-host:post-pickup-rehash"}
        self.files["host.json"] = dump(self.host)

    def make_xml(self) -> bytes:
        tags = "".join(f"<{x}>Disable</{x}>" for x in mod.DISABLE_TAGS)
        text = f"<Configuration>{tags}<MemoryInMB>8192</MemoryInMB><MappedFolders><MappedFolder><HostFolder>C:\\stage\\in</HostFolder><SandboxFolder>C:\\WSBInput</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder><MappedFolder><HostFolder>C:\\stage\\out</HostFolder><SandboxFolder>C:\\WSBOutput</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder></MappedFolders><LogonCommand><Command>C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe -NoLogo -NoProfile -NonInteractive -Command \"&amp; ([scriptblock]::Create([IO.File]::ReadAllText('C:\\WSBInput\\r15b-bootstrap.ps1',[Text.Encoding]::UTF8)))\"</Command></LogonCommand></Configuration>"
        return text.encode("utf-8")

    def bundle_files(self) -> dict[str, bytes]:
        batch = "r15b-20261224T100000"
        shutdown = stop("host-h1.log")
        rst = {"restartCount": 1, "shutdownEvidence": shutdown, **{k: True for k in ("gracefulShutdownBeforeRestart", "preRestartIsolationOk", "samePackageVerifiedAfterRestart", "loadedClientResourceVerifiedAfterRestart", "systemChannelStillDisabled", "browserObserverAliveAfterRestart", "configReadbackMatches", "historyAllFieldsAndOrderMatch", "auditCompletedBeforePostRestartSend", "behaviorConsistentAfterRestart")}}
        observations = {"INST-01": {"serverRuntimeLoadEvidence": {"verified": True, "expectedHostPid": 7100, "observedHostPid": 7100, "sha256": mod.PINNED_INDEX_JS_SHA256}}, "RST-01": rst}
        cleanup = {"batchId": batch, "runtimeRemoved": True, "cleanupErrorsCount": 0, "cleanupErrors": [], "registeredProcs": ["host-h1.log", "host-h2.log"], "procsStopped": [shutdown, stop("host-h2.log")], "abortedStage": None}
        audit = lambda pid, t: {"schemaVersion": 1, "hostPid": pid, "hostVersion": "0.3.0-rc.5", "notifierLoads": [{"runtime": "cjs", "relativePath": "lib/index.js", "bytes": 1234, "sha256": mod.PINNED_INDEX_JS_SHA256, "observedAtMs": t}]}
        fps = {"meta.json": {"runKind": "real-host-r15b", "synthetic": False, "batchId": batch, "abortedStage": None, "abortedReason": None}, "results-summary.json": {"batchId": batch}, "evidence/observations.json": observations, "evidence/cleanup.json": cleanup, "evidence/runtime-load-host-h1.log.json": audit(7100, 1001), "evidence/runtime-load-host-h2.log.json": audit(7200, 2002), "evidence/host-h1.log": b"DeepSeek Harness http://127.0.0.1:51234/\n", "evidence/host-h2.log": b"DeepSeek Harness http://127.0.0.1:51235/\n"}
        return {k: v if isinstance(v, bytes) else dump(v) for k, v in fps.items()}

    def make_zip(self, files: dict[str, bytes]) -> bytes:
        path = self.root / "fixture.zip"
        if path.exists():
            path.unlink()
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for name in sorted(files):
                z.writestr(name, files[name])
        return path.read_bytes()

    def rebind(self) -> None:
        for name in list(self.bundle):
            if name in self.files:
                self.bundle[name] = self.files[name]
        self.zip_raw = self.make_zip(self.bundle)
        self.result["resultsZipSha256"], self.result["resultsZipBytes"] = sha(self.zip_raw), len(self.zip_raw)
        self.files["result.json"] = dump(self.result)
        self.files["r15b-results.zip"] = self.zip_raw
        for name in ("started.json", "result.json", "r15b-results.zip"):
            self.host["guestOutputHashes"][name] = {"sha256": sha(self.files[name]), "bytes": len(self.files[name]), "observedBy": "physical-host:post-pickup-rehash"}
        self.host["resultsZip"] = {"file": "r15b-results.zip", "sha256": sha(self.zip_raw), "bytes": len(self.zip_raw), "observedBy": "physical-host:post-pickup-rehash"}
        self.files["host.json"] = dump(self.host)

    def write(self) -> pathlib.Path:
        (self.root / "original-runtime.zip").write_bytes(self.runtime_bytes)
        (self.root / "original-r15-kit.zip").write_bytes(self.kit_zip)
        (self.root / "original-kit-MANIFEST.sha256").write_bytes(self.kit_manifest)
        for n, raw in self.files.items():
            if ".." in n or "\\" in n or ":" in n:
                continue
            (self.root / n).parent.mkdir(parents=True, exist_ok=True)
            (self.root / n).write_bytes(raw)
        return self.root


class HostReviewTests(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory(prefix="r15b-host-review-st-")
        self.addCleanup(self.td.cleanup)

    def fixture(self, name: str) -> Fixture:
        root = pathlib.Path(self.td.name) / name
        root.mkdir()
        return Fixture(root)

    def test_original_archive_checks_pass_with_explicit_provenance_gaps(self):
        f = self.fixture("original")
        archive = f.write()
        env = mod.verify_environment_archive(archive)
        self.assertEqual(env["errors"], [])
        self.assertEqual(env["gaps"], [])
        self.assertEqual(env["verdict"], "PASS")
        self.assertIn("not an independent host NIC measurement", env["limitations"])
        with tempfile.TemporaryDirectory() as td:
            bus = mod.verify_business_archive(archive, extract_dir=pathlib.Path(td) / "strict", frozen_runner=lambda *a, **k: {"ok": True, "corePassed": True, "errors": []})
            self.assertEqual(bus["release"]["errors"], [])
            self.assertEqual(bus["frozenVerifier"]["errors"], [])
            self.assertEqual(bus["errors"], [])
            self.assertEqual(bus["verdict"], "PASS")
            self.assertTrue(bus["ok"])
            self.assertTrue(bus["guestClaimsAreNotVerdicts"])
            self.assertTrue(bus["release"]["osLevelIndependentGuestProcessProof"] is False)
        out = mod.verify_archive(archive, frozen_runner=lambda *a, **k: {"ok": True, "corePassed": True, "errors": []})
        self.assertEqual(out["errors"], [])
        self.assertTrue(out["ok"])
        self.assertEqual(out["verdict"], "PASS")
        self.assertTrue(out["identityBinding"]["environmentBusinessMatch"])

    def test_missing_h2_graceful_release_is_rejected_even_if_cleanup_and_guest_ok_claim_pass(self):
        good = self.fixture("release-good").write()
        with tempfile.TemporaryDirectory() as td:
            self.assertEqual(mod.verify_business_archive(good, extract_dir=pathlib.Path(td) / "ok", frozen_runner=lambda *a, **k: {"ok": True, "corePassed": True, "errors": []})["errors"], [])
        f = self.fixture("release-missing")
        files = f.bundle_files()
        cl = json.loads(files["evidence/cleanup.json"])
        cl["procsStopped"] = [x for x in cl["procsStopped"] if x["label"] != "host-h2.log"]
        f.files["evidence/cleanup.json"] = dump(cl)
        f.rebind()
        archive = f.write()
        with tempfile.TemporaryDirectory() as td:
            bus = mod.verify_business_archive(archive, extract_dir=pathlib.Path(td) / "strict", frozen_runner=lambda *a, **k: {"ok": True, "corePassed": True, "errors": []})
            self.assertFalse(bus["ok"])
            self.assertEqual(bus["verdict"], "INCOMPLETE")
            self.assertEqual(bus["errors"], [])
            self.assertTrue(any("host-h2.log" in g for g in bus["gaps"]))
            self.assertFalse(bus["release"]["ok"])
        env = mod.verify_environment_archive(archive)
        self.assertEqual(env["errors"], [])

    def test_forced_or_nonzero_stop_and_blank_release_not_evidence(self):
        for mode in ("forced", "nonzero", "mismatch"):
            f = self.fixture(mode)
            files = f.bundle_files()
            cl = json.loads(files["evidence/cleanup.json"])
            if mode == "forced":
                cl["procsStopped"][1].update(graceful=False, forcedKill=True, mechanism="force-kill")
            elif mode == "nonzero":
                cl["procsStopped"][1]["exitCode"] = 7
            else:
                cl["procsStopped"][0] = {**stop("host-h1.log"), "mechanism": "ctrl-break-graceful"}
            f.files["evidence/cleanup.json"] = dump(cl)
            f.rebind()
            with tempfile.TemporaryDirectory() as td:
                bus = mod.verify_business_archive(f.write(), extract_dir=pathlib.Path(td) / "s", frozen_runner=lambda *a, **k: {"ok": True, "corePassed": True, "errors": []})
                self.assertFalse(bus["ok"], mode)
                self.assertEqual(bus["verdict"], "FAIL")
                self.assertTrue(any("not-observed-graceful" in e or "not-identical" in e for e in bus["errors"]), bus["errors"])
        blank = {"ok": True, "cleanup": {"ok": True}, "businessEvaluation": {"overallPassed": True}}
        f = self.fixture("blank")
        with tempfile.TemporaryDirectory() as td:
            bus = mod.verify_business_archive(f.write(), extract_dir=pathlib.Path(td) / "s", frozen_runner=lambda *a, **k: blank)
            self.assertFalse(bus["ok"])
            self.assertEqual(bus["release"]["errors"], [])
            self.assertIn("physical-host-frozen-verifier-verdict-not-ok-plus-core-passed", bus["errors"])  # sparse mock cannot assert business pass

    def test_fake_guest_ok_is_never_the_business_verdict(self):
        f = self.fixture("fake-guest")
        f.result["ok"] = True
        f.files["result.json"] = dump(f.result)
        f.rebind()
        seen = []
        def reject(path, **kwargs):
            seen.append(path)
            return {"invoked": True, "ok": False, "corePassed": False, "errors": ["frozen-kit-did-not-pass-directory-integrity-16-items-and-cleanup"]}
        with tempfile.TemporaryDirectory() as td:
            bus = mod.verify_business_archive(f.write(), extract_dir=pathlib.Path(td) / "s", frozen_runner=reject)
            self.assertEqual(len(seen), 1)
            self.assertFalse(bus["ok"])
            self.assertEqual(bus["verdict"], "FAIL")
            self.assertTrue(any("frozen-kit-did-not-pass" in e for e in bus["errors"]))
            self.assertEqual(bus["provenance"]["runId"], "1" * 32)
            self.assertTrue(bus["guestClaimsAreNotVerdicts"])

    def test_zip_traversal_and_unexpected_members_are_rejected_before_writing(self):
        for bad in ("../escape.txt", "evidence/../../escape.txt", "C:/escape.txt", "evidence/r15b-results.zip", "unknown.txt", "evidence\\escape.txt"):
            f = self.fixture("zip-" + sha(bad.encode())[:8])
            f.bundle[bad] = b"evil"
            f.rebind()
            archive = f.write()
            dest = pathlib.Path(self.td.name) / ("extract-" + sha(bad.encode())[:10]) / "strict"
            z = mod.strict_extract_results_zip(archive / "r15b-results.zip", dest)
            self.assertFalse(z["ok"], bad)
            self.assertFalse(z["extracted"])
            self.assertFalse(dest.exists())
            self.assertTrue(any("not-canonical" in e or "not-whitelisted" in e for e in z["errors"]), z["errors"])
            self.assertFalse((archive.parent / "escape.txt").exists())

    def test_zip_symlink_duplicate_oversize_wrong_expected_digest_are_rejected(self):
        root = pathlib.Path(self.td.name) / "zip-attrs"
        root.mkdir()
        paths = {}
        def build(name, mutate):
            p = root / (name + ".zip")
            with zipfile.ZipFile(p, "w") as z:
                zi = zipfile.ZipInfo("meta.json")
                if mutate == "symlink":
                    zi.external_attr = (0o120777 << 16)
                    z.writestr(zi, b"x")
                elif mutate == "duplicate":
                    z.writestr("meta.json", b"{}")
                    z.writestr("meta.json", b"{}")
                elif mutate == "oversize":
                    z.writestr("meta.json", b"0" * (mod.MAX_MEMBER_BYTES + 1), compress_type=zipfile.ZIP_DEFLATED)
                else:
                    z.writestr("meta.json", b"{}")
            paths[name] = p
        for name in ("symlink", "duplicate", "oversize", "normal"):
            build(name, name)
        for name in ("symlink", "duplicate", "oversize"):
            out = root / ("x-" + name)
            res = mod.strict_extract_results_zip(paths[name], out)
            self.assertFalse(res["ok"], name)
            self.assertFalse(out.exists())
        verified = mod.strict_extract_results_zip(paths["normal"], root / "verified", expected_sha256="0" * 64, expected_size=100)
        self.assertFalse(verified["ok"])
        self.assertTrue(any("vs-trusted-capture" in e for e in verified["errors"]))

    def test_environment_tamper_external_dns_and_time_order_fail(self):
        f = self.fixture("env-bad")
        snap = json.loads(f.files["network-initial.json"])
        snap["dns"]["dotnetRecords"][0]["addresses"] = ["8.8.8.8"]
        snap["dns"]["systemRecords"][0]["addresses"] = ["8.8.8.8"]
        f.files["network-initial.json"] = dump(snap)
        env = mod.verify_environment_archive(f.write())
        self.assertEqual(env["verdict"], "FAIL")
        self.assertTrue(any("has-external-address" in e for e in env["errors"]))
        g = self.fixture("env-order")
        snap = json.loads(g.files["network-initial.json"])
        snap["capturedAtUtc"] = "2026-12-24T10:00:07.0000000Z"
        g.files["network-initial.json"] = dump(snap)
        env = mod.verify_environment_archive(g.write())
        self.assertEqual(env["verdict"], "FAIL")
        self.assertIn("observation-time-order-invalid:guest-started<=initial<=final<=ended", env["errors"])

    def test_outer_config_or_meta_identity_tamper_fails(self):
        f = self.fixture("meta-bad")
        m = copy.deepcopy(f.meta)
        m["challenge"] = "3" * 32
        f.files["run-meta.json"] = dump(m)
        env = mod.verify_environment_archive(f.write())
        self.assertEqual(env["verdict"], "FAIL")
        self.assertIn("challenge-host-meta-mismatch", env["errors"])
        f2 = self.fixture("config-bad")
        f2.files["config.xml"] = f2.files["config.xml"].replace(b"<Networking>Disable</Networking>", b"<Networking>Enable</Networking>")
        env = mod.verify_environment_archive(f2.write())
        self.assertEqual(env["verdict"], "FAIL")
        self.assertTrue(any("sha-binding-mismatch" in e or "security-flags" in e for e in env["errors"]))

    def test_new_provenance_gap_controls_static_outer_claim_missing_challenge_and_pickup_tamper(self):
        f = self.fixture("static-outer")
        outer = json.loads(f.outer_raw)
        outer["topLevelPolicyFieldsAreConfiguredAssertionsNotMeasured"] = False
        outer["actualGuestNetworkObservedByPhysicalHost"] = True
        f.files["outer-isolation-evidence.json"] = dump(outer)
        env = mod.verify_environment_archive(f.write())
        self.assertEqual(env["verdict"], "FAIL")
        self.assertTrue(any("configured-not-measured" in e or "sha-binding" in e for e in env["errors"]))
        g = self.fixture("no-challenge")
        snap = json.loads(g.files["network-final.json"])
        del snap["challenge"]
        g.files["network-final.json"] = dump(snap)
        env = mod.verify_environment_archive(g.write())
        self.assertEqual(env["verdict"], "FAIL")
        self.assertTrue(any("did-not-echo-host-injected" in e for e in env["errors"]))
        h = self.fixture("pickup-tamper")
        archive = h.write()
        (archive / "result.json").write_bytes((archive / "result.json").read_bytes() + b" ")
        with tempfile.TemporaryDirectory() as td:
            bus = mod.verify_business_archive(archive, extract_dir=pathlib.Path(td) / "strict", frozen_runner=lambda *a, **k: {"ok": True, "corePassed": True, "errors": []})
            self.assertEqual(bus["verdict"], "FAIL")
            self.assertEqual(bus["stage"], "provenance-or-zip")
            self.assertTrue(any("no-longer-matches-host-pickup-digest" in e for e in bus["errors"]))

    def test_real_physical_host_frozen_verifier_entry_is_invoked_and_rejects_fixture(self):
        archive = self.fixture("real-node").write()
        with tempfile.TemporaryDirectory() as td:
            res = mod.verify_business_archive(archive, extract_dir=pathlib.Path(td) / "strict", node_exe=str(pathlib.Path(sys.executable)))
            # sys.executable is Python, not Node: this negative control must fail invocation, never pass.
            self.assertFalse(res["ok"])
            self.assertFalse(res["frozenVerifier"].get("corePassed", False))
        node = next((p for p in (r"D:\Apps\NodeJS\node.exe", mod.shutil.which("node")) if p and pathlib.Path(p).is_file()), None)
        self.assertIsNotNone(node, "offline host Node executable required for this control")
        with tempfile.TemporaryDirectory() as td:
            res = mod.verify_business_archive(archive, extract_dir=pathlib.Path(td) / "strict", node_exe=node)
            frozen = res["frozenVerifier"]
            self.assertTrue(frozen["invoked"])
            self.assertIsInstance(frozen["processReturnCode"], int)
            self.assertNotEqual(frozen["processReturnCode"], 0)
            self.assertFalse(frozen["corePassed"])
            self.assertFalse(res["ok"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
