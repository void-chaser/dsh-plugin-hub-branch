import json, sys
path, root, image, network, project = sys.argv[1:6]
errors = []
def check(ok, message):
    if not ok: errors.append(message)
def normalize_extra_hosts(value):
    # Compose v2 may render extra_hosts as a dict or a list of host=target.
    if isinstance(value, dict):
        return set(value.items())
    if isinstance(value, list) and all(isinstance(item, str) for item in value):
        result = set()
        for item in value:
            if "=" not in item:
                return None
            host, target = item.split("=", 1)
            result.add((host, target))
        return result
    return None
with open(path, encoding="utf-8") as handle:
    data = json.load(handle)
check(data.get("name") == project, "unexpected project name")
services = data.get("services") or {}
check(set(services) == {"prepare", "runner"}, "unexpected services")
expected_volumes = {
    ("bind", root + "/input", "/input", True),
    ("bind", root + "/work", "/work", False),
    ("bind", root + "/reports", "/reports", False),
}
for name in ("prepare", "runner"):
    svc = services.get(name) or {}
    check(svc.get("image") == image, name + ": unexpected image")
    check(svc.get("user") == "1000:1001", name + ": user is not 1000:1001")
    check(svc.get("read_only") is True, name + ": root filesystem is writable")
    check(not svc.get("privileged"), name + ": privileged")
    check(svc.get("cap_drop") == ["ALL"], name + ": cap_drop is not ALL")
    check(not svc.get("cap_add"), name + ": cap_add is present")
    check(svc.get("security_opt") == ["no-new-privileges:true"], name + ": no-new-privileges missing")
    check(not svc.get("ports"), name + ": publishes ports")
    check(not svc.get("devices"), name + ": maps devices")
    check(not svc.get("volumes_from"), name + ": uses volumes_from")
    for unsafe in ("pid", "ipc", "uts", "userns_mode"):
        check(not svc.get(unsafe), name + ": unexpected " + unsafe)
    actual = set()
    for volume in svc.get("volumes") or []:
        if isinstance(volume, dict):
            actual.add((volume.get("type"), volume.get("source"), volume.get("target"), bool(volume.get("read_only"))))
    check(actual == expected_volumes, name + ": unexpected bind mount set")
    env = svc.get("environment") or {}
    if isinstance(env, dict):
        check(not any(str(k).lower() in {"http_proxy", "https_proxy", "all_proxy"} for k in env), name + ": baked proxy variable")
    if name == "runner":
        check(svc.get("network_mode") == "none", "runner: network_mode is not none")
        check(not svc.get("networks"), "runner: attached to a network")
        check(not svc.get("extra_hosts"), "runner: extra_hosts present")
    else:
        check(set((svc.get("networks") or {}).keys()) == {"ci-net"}, "prepare: unexpected network attachment")
        check(normalize_extra_hosts(svc.get("extra_hosts")) == {("host.docker.internal", "host-gateway")}, "prepare: unexpected extra_hosts")
networks = data.get("networks") or {}
check(set(networks) == {"ci-net"}, "unexpected top-level networks")
check((networks.get("ci-net") or {}).get("name") == network, "unexpected network name")
check((networks.get("ci-net") or {}).get("driver") == "bridge", "unexpected network driver")
if errors:
    print("compose_contract=FAIL")
    for item in errors: print(" - " + item)
    sys.exit(1)
print("compose_contract=OK services=prepare,runner user=1000:1001 caps=ALL=drop network=runner:none,prepare:ci-net")
print("mounts=input:/input:ro,work:/work:rw,reports:/reports:rw; no docker socket or extra host paths")
