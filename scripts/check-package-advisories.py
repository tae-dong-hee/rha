"""Fail CI on published advisories for resolved Maven and Alpine runtime packages."""
import argparse
import json
from pathlib import Path
import subprocess
import time
from urllib.request import Request, urlopen
from urllib.error import URLError


def alpine_packages(image):
    data = subprocess.check_output(
        ["docker", "run", "--rm", "--entrypoint", "sh", image, "-ec",
         "cat /etc/alpine-release; cat /lib/apk/db/installed"], text=True)
    release, records = data.split("\n", 1)
    ecosystem = "Alpine:v" + ".".join(release.split(".")[:2])
    packages = set()
    for record in records.strip().split("\n\n"):
        fields = dict(line.split(":", 1) for line in record.splitlines() if ":" in line)
        packages.add((fields.get("o", fields["P"]), fields["V"]))
    return ecosystem, packages


def check(ecosystem, packages):
    packages = sorted(packages)
    if not packages:
        raise ValueError(f"No inventory for {ecosystem}")
    findings = []
    for start in range(0, len(packages), 100):
        batch = packages[start:start + 100]
        body = {"queries": [{"package": {"name": n, "ecosystem": ecosystem}, "version": v}
                            for n, v in batch]}
        request = Request("https://api.osv.dev/v1/querybatch", json.dumps(body).encode(),
                          headers={"Content-Type": "application/json"})
        for attempt in range(3):
            try:
                with urlopen(request, timeout=40) as response:
                    results = json.load(response)["results"]
                break
            except (URLError, TimeoutError):
                if attempt == 2:
                    raise
                time.sleep(2 ** attempt)
        if len(batch) != len(results):
            raise ValueError("Incomplete OSV response")
        for (name, version), result in zip(batch, results):
            if result.get("next_page_token") or result.get("vulns"):
                findings.append((name, version, [v["id"] for v in result.get("vulns", [])]))
    print(f"{ecosystem}: {len(packages)} packages checked, {len(findings)} affected", flush=True)
    for item in findings:
        print(*item)
    return not findings


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--maven", type=Path)
    parser.add_argument("--image", action="append", default=[])
    args = parser.parse_args()
    checks = []
    if args.maven:
        coordinates = (line.split(":") for line in args.maven.read_text().splitlines())
        checks.append(check("Maven", {(g + ":" + a, v) for g, a, v in coordinates}))
    for image in args.image:
        checks.append(check(*alpine_packages(image)))
    raise SystemExit(0 if checks and all(checks) else 1)
