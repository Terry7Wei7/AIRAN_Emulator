"""Score an Emulator scenario generation endpoint on held-out seed prompts."""

import argparse
import json
import os
from pathlib import Path
import time
from urllib.error import URLError
from urllib.request import Request, urlopen


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("endpoint", help="Full Emulator /api/scenario-templates/generate URL")
    parser.add_argument("--cases", type=Path, default=Path(__file__).with_name("baseline.jsonl"))
    args = parser.parse_args()

    cases = [json.loads(line) for line in args.cases.read_text(encoding="utf-8").splitlines()
             if line.strip()]
    if not cases:
        parser.error("no evaluation cases")
    headers = {"Content-Type": "application/json"}
    session = os.environ.get("SCENARIO_EVAL_SESSION")
    csrf_token = os.environ.get("SCENARIO_EVAL_CSRF_TOKEN")
    if session and csrf_token:
        headers.update({"Cookie": f"JSESSIONID={session}", "X-CSRF-TOKEN": csrf_token})
    elif session or csrf_token:
        parser.error("set both SCENARIO_EVAL_SESSION and SCENARIO_EVAL_CSRF_TOKEN")

    passed = 0
    for case in cases:
        request = Request(args.endpoint, data=json.dumps({"prompt": case["prompt"]}).encode(),
                          headers=headers)
        started = time.monotonic()
        failures = {}
        try:
            with urlopen(request, timeout=100) as response:
                config = json.load(response)
            for field, expected in case["expected"].items():
                actual = config.get(field)
                if actual != expected:
                    failures[field] = {"expected": expected, "actual": actual}
        except (URLError, TimeoutError, ValueError, AttributeError) as error:
            failures["request"] = str(error)
        passed += not failures
        print(json.dumps({"id": case["id"], "seconds": round(time.monotonic() - started, 3),
                          "differences": failures}, ensure_ascii=False))
    print(f"Passed {passed}/{len(cases)}")
    return int(passed != len(cases))


if __name__ == "__main__":
    raise SystemExit(main())
