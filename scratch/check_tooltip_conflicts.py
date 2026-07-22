import os
import re

def check_conflicts(directory):
    for root, dirs, files in os.walk(directory):
        for file in files:
            if file.endswith('.tsx') or file.endswith('.ts'):
                path = os.path.join(root, file)
                try:
                    with open(path, 'r', encoding='utf-8') as f:
                        content = f.read()
                        
                        # Check for recharts tooltip import
                        recharts_tooltip = re.search(r'import\s+\{([^}]*Tooltip[^}]*)\}\s+from\s+[\'"]recharts[\'"]', content)
                        # Check for ui tooltip import
                        ui_tooltip = re.search(r'import\s+\{([^}]*Tooltip[^}]*)\}\s+from\s+[\'"].*/ui/tooltip[\'"]', content)
                        
                        if recharts_tooltip and ui_tooltip:
                            # Check if recharts tooltip is aliased
                            recharts_import_content = recharts_tooltip.group(1)
                            if 'as' not in recharts_import_content or 'Tooltip' in recharts_import_content.split('as')[-1]:
                                print(f"Conflict found in {path}")
                except Exception as e:
                    print(f"Error reading {path}: {e}")

if __name__ == "__main__":
    check_conflicts(r'c:\Users\DELL\Desktop\PROJECT ON-GOING\YAMASHITA\YAMASHITA APP\src')
