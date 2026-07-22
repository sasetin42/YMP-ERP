import os

root_dir = r"c:\Users\DELL\Desktop\PROJECT ON-GOING\YAMASHITA\YAMASHITA APP"
terms = ["register", "serviceWorker", "sw.js"]

for dirpath, dirnames, filenames in os.walk(root_dir):
    if "node_modules" in dirpath or ".next" in dirpath or ".git" in dirpath or ".idx" in dirpath:
        continue
    for filename in filenames:
        if filename.endswith((".ts", ".tsx", ".js", ".json", ".html")):
            filepath = os.path.join(dirpath, filename)
            try:
                with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
                    content = f.read()
                    for term in terms:
                        if term in content:
                            print(f"Found '{term}' in {filepath}")
            except:
                pass
