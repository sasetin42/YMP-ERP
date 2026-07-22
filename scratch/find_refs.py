import os

search_terms = ["main-app.js", "app-pages-internals.js", "page.js", "layout.js", "layout.css"]
root_dir = r"c:\Users\DELL\Desktop\PROJECT ON-GOING\YAMASHITA\YAMASHITA APP"

print("Starting search...")
for dirpath, dirnames, filenames in os.walk(root_dir):
    if "node_modules" in dirpath or ".next" in dirpath or ".git" in dirpath or ".idx" in dirpath:
        continue
    for filename in filenames:
        filepath = os.path.join(dirpath, filename)
        try:
            with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
                content = f.read()
                for term in search_terms:
                    if term in content:
                        print(f"Found '{term}' in {filepath}")
        except Exception as e:
            pass
print("Search complete.")
