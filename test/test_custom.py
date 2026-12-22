"""Custom layouts stay in the reader's browser. No production connections."""
import os
from playwright.sync_api import sync_playwright, expect
from browser_fixture import context, create, page, home, issues
from live_files import pick

def positions(tab):
    tab.wait_for_timeout(180)
    return tab.locator("#pieces .piece").evaluate_all("""nodes=>nodes.map(n=>{
      const r=n.getBoundingClientRect();
      return [r.left,r.top,r.width,r.height].map(v=>Math.round(v*10)/10)
    })""")

def screen(tab,name):
    if os.environ.get("CUSTOM_CAPTURE"):
        tab.locator("#dialog").screenshot(path="../"+name+".png")
    assert not tab.locator("#dialog,.sp-pinned,.se-head,.se-tools,.se-body,.sp-foot,.sp-menu,.sp-detail").evaluate_all(
        "els=>els.filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+1).map(e=>e.className)")

def run(browser,mobile):
    ctx=context(browser,mobile)
    tab=page(ctx,home)
    click=lambda css: tab.locator(css).click()
    create(tab,False,False)
    click("#reader-start")
    pick(tab,"five-flow")
    for i in range(5):
        click("#wide-draw")
        expect(tab.locator("#pieces .piece")).to_have_count(i+1)
    if not mobile:
        click("#zoom-out")
    before=positions(tab)
    click("#find-spread")
    size="phone" if mobile else "pc"
    screen(tab,size+"-picker")
    for term in ["자유","자유 배열","자유 스프레드","사용자 지정","커스텀"]:
        tab.locator(".sp-search input").fill(term)
        expect(tab.locator(".sp-free.sp-hit")).to_be_visible()
        expect(tab.locator(".sp-rows .sp-empty")).not_to_contain_text("없어요")
    tab.locator(".sp-search input").fill("")
    if mobile:
        click(".sp-row[data-spread=year]")
        screen(tab,size+"-preview")
        click(".sp-mobile-free")
    else:
        click(".sp-free")
    expect(tab.locator("#spread-active")).to_have_text("자유 배열")
    after=positions(tab)
    assert before==after,(before,after)
    print(size,"자유 배열 전환 전후 화면상 위치와 크기 일치")
    click("#find-spread")
    click(".sp-mine")
    click(".sp-create")
    expect(tab.locator(".se-slot")).to_have_count(0)
    click(".se-cancel")
    click(".sp-save")
    expect(tab.locator(".se-slot")).to_have_count(5)
    tab.locator(".se-name").fill("나의 배치")
    tab.locator(".se-label").fill("기준점")
    screen(tab,size+"-edit")
    click(".se-save")
    expect(tab.locator(".sp-title h3")).to_have_text("나의 배치")
    screen(tab,size+"-mine")
    click(".sp-favorite")
    click(".sp-apply")
    expect(tab.locator("#spread-active")).to_contain_text("나의 배치")
    expect(tab.locator("#slot-marks")).to_contain_text("기준점")
    click("#find-spread")
    tab.locator(".sp-search input").fill("커스텀 기준점")
    expect(tab.locator(".sp-row")).to_have_count(1)
    click(".sp-row")
    click(".sp-edit")
    tab.locator(".se-name").fill("수정한 배열")
    click(".se-next")
    click(".se-add")
    expect(tab.locator(".se-slot")).to_have_count(6)
    click(".se-remove")
    click(".se-save")
    expect(tab.locator("#spread-active")).to_contain_text("나의 배치")
    expect(tab.locator(".sp-key").nth(1)).to_contain_text("기준점")
    expect(tab.locator(".sp-favorite")).to_have_attribute("aria-pressed","true")
    click(".sp-apply")
    expect(tab.locator("#spread-active")).to_contain_text("수정한 배열")
    click("#find-spread")
    click(".sp-save")
    click(".se-new")
    expect(tab.locator(".se-slot")).to_have_count(0)
    tab.locator(".se-name").fill("직접 만든 배열")
    for x in [.15,.45,.8]:
        grid=tab.locator(".se-grid")
        rect=grid.bounding_box()
        grid.click(position={"x":rect["width"]*x,"y":rect["height"]*.4})
    expect(tab.locator(".se-slot")).to_have_count(3)
    if not mobile:
        slot=tab.locator(".se-slot").last
        box=slot.bounding_box()
        tab.mouse.move(box["x"]+13,box["y"]+15)
        tab.mouse.down()
        tab.mouse.move(box["x"]+13,box["y"]+70,steps=5)
        tab.mouse.up()
        assert slot.bounding_box()["y"]>box["y"]+48
    click(".se-save")
    expect(tab.locator(".sp-title h3")).to_have_text("직접 만든 배열")
    click("#close")
    # A new room in the same browser should load both layouts and the star.
    t=page(ctx,home)
    create(t,False,False)
    t.locator("#reader-start").click()
    click=lambda css: t.locator(css).click()
    click("#find-spread")
    click(".sp-mine")
    expect(t.locator(".sp-row")).to_have_count(2)
    click("[data-scope=favorites]")
    expect(t.locator(".sp-row")).to_have_count(1)
    click(".sp-row")
    click(".sp-delete")
    click(".sp-confirm-delete")
    expect(t.locator(".sp-row")).to_have_count(1)
    expect(t.locator(".sp-row")).to_contain_text("직접 만든 배열")
    expect(t.locator("#spread-shortcuts button")).to_have_count(0)
    assert not issues,issues
    print(size,"배열 저장, 편집, 즐겨찾기, 재사용, 삭제 통과")
    ctx.close()

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv("CHROME","/usr/bin/chromium"),headless=True,
            args=["--disable-gpu","--disable-dev-shm-usage","--no-sandbox"])
        try:
            for mobile in (False,True):run(browser,mobile)
        finally:
            if issues:print(issues[:3])
            browser.close()
