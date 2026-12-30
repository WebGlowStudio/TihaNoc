from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for name, vp, mob in [("mobile", {"width":390,"height":844}, True), ("desktop", {"width":1440,"height":900}, False)]:
        pg = b.new_page(viewport=vp, is_mobile=mob, has_touch=mob)
        pg.on("console", lambda m: print(name, "console", m.type, m.text, m.location) if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: print(name, "pageerror", e))
        pg.on("response", lambda r: print(name, r.status, r.url) if r.status >= 400 else None)
        pg.on("requestfailed", lambda r: print(name, "failed", r.url, r.failure))
        pg.goto("https://webglowstudio.github.io/TihaNoc/?v=1"); pg.wait_for_timeout(2000)
        pg.click("#startBtn"); pg.wait_for_timeout(1500)
        for l in [2,3,4,5,1]:
            pg.click(f"#levels button[data-lvl='{l}']"); pg.wait_for_timeout(3200)
        pg.click("#soundBtn"); pg.wait_for_timeout(1000)
        pg.close()
    b.close()
print("finished")
