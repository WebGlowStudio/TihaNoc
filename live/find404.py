from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for i in range(3):
        pg = b.new_page(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True)
        pg.on("response", lambda r: print(i, r.status, r.url))
        pg.goto("https://webglowstudio.github.io/TihaNoc/?v=1"); pg.wait_for_timeout(2000)
        pg.click("#startBtn"); pg.wait_for_timeout(1500)
        pg.close()
    b.close()
