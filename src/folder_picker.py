"""Run the Windows folder dialog on its own UI thread outside the HTTP server."""

import sys
import tkinter as tk
from tkinter import filedialog


if __name__ == "__main__":
    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    try:
        path = filedialog.askdirectory(parent=root, title=sys.argv[1], mustexist=True)
        if path:
            sys.stdout.write(path)
    finally:
        root.destroy()
