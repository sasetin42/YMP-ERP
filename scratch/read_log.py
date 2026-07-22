import sys
sys.stdout.reconfigure(encoding='utf-8')

import os

files = ["build_log.txt", "build_error_fn.txt", "build_output_current.txt", "build.log"]
root = r"c:\Users\DELL\Desktop\PROJECT ON-GOING\YAMASHITA\YAMASHITA APP"

for f in files:
    path = os.path.join(root, f)
    if os.path.exists(path):
        print(f"=== Content of {f} (Last 30 lines) ===")
        try:
            # Try utf-16 first
            with open(path, 'r', encoding='utf-16') as fh:
                lines = fh.readlines()
        except Exception:
            try:
                with open(path, 'r', encoding='utf-8', errors='ignore') as fh:
                    lines = fh.readlines()
            except Exception as e:
                print(f"Failed to read {f}: {e}")
                continue
        for line in lines[-30:]:
            print(line.strip())
        print("======================\n")
