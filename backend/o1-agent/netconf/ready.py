"""Check local listeners without creating noisy, incomplete SSH handshakes."""
import sys
from pathlib import Path
ports = set()
for name in ("/proc/net/tcp", "/proc/net/tcp6"):
    for line in Path(name).read_text().splitlines()[1:]:
        fields = line.split()
        if fields[3] == "0A":
            ports.add(int(fields[1].split(":")[-1], 16))
sys.exit(0 if {830, 8080} <= ports else 1)
