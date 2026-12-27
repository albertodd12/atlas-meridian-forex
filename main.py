"""Atlas Meridian Forex sandbox entrypoint.

Trading happens live on predicted.gg from node/bot.mjs, outside this
sandbox. The only artifact the scorer needs from here is the bind
receipt, so this program streams PREDICTED.json from the repository
root into /output in small blocks and makes the copy world-readable.
"""

import os
import sys

BLOCK = 8192


def find_receipt():
    roots = ["/bot", os.path.dirname(os.path.abspath(__file__)), os.getcwd()]
    for root in roots:
        candidate = os.path.join(root, "PREDICTED.json")
        if os.path.isfile(candidate):
            return candidate
    return None


def copy_stream(source, destination):
    total = 0
    with open(source, "rb") as reader, open(destination, "wb") as writer:
        while True:
            block = reader.read(BLOCK)
            if not block:
                break
            writer.write(block)
            total += len(block)
    return total


def main():
    source = find_receipt()
    if source is None:
        sys.stderr.write("PREDICTED.json missing\n")
        return 1
    os.makedirs("/output", exist_ok=True)
    destination = "/output/PREDICTED.json"
    written = copy_stream(source, destination)
    os.chmod(destination, 0o644)
    print("PREDICTED.json -> /output (%d bytes)" % written)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
