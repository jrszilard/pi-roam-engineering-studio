// Optional real browser test in an isolated test server, not an existing user's Pi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { root } from './source.ts';
import { BACKGROUND_CONTEXT as context, Workspace, until } from '@earendil-works/pi-roam/v1';
import { makeWorkspace, Things } from '@earendil-works/pi-roam/v1/server';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { scriptedTest } from '../mode.js';
import { BROWSER_SKIP, DESKTOP, openPage, owner, within, ids, testModelProvider, TEST_MODEL_PROVIDER } from '@earendil-works/pi-roam/v1/testing';
import { Review, ReviewView } from '../contract.ts';

test('render, pin and restore after reload in Roam', { skip: BROWSER_SKIP }, async () => {
  const page = await openPage({ plugins: [root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
  const { browser, server } = page;
  try {
    const pi = await server.host.root(async ctx => (await ctx.get(Things, {})).pi({}, ctx), context);
    const provider = await testModelProvider(server, { workspace: pi, by: page.as, script: ['Scripted response'] }, context);
    const { workspace } = await server.host.root(async ctx =>
      makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
        workspace: pi, name: 'Review', by: { kind: 'person', person: page.as.person },
        input: { model: { provider, model: ids.model('faux-1'), thinking: 'off' } },
      }, ctx), context);
    const thing = await server.host.root(async ctx => {
      const place = await ctx.get(Workspace, { workspace });
      await until(place.state, () => place.makeThing !== undefined, within('make', ctx));
      return (await place.makeThing!({ kind: Review.name, name: 'Sliding caddy', input: {} }, ctx)).thing;
    }, context, { principal: page.as });
    const path = `/w/${pi}/${workspace}/t/${thing}?view=${ReviewView}`;
    await page.open(path);
    await browser.wait("document.querySelector('.es-machine [data-member=tray]')");
    if (process.env.STUDIO_SHOT) await browser.screenshot(process.env.STUDIO_SHOT);
    await browser.click('[data-field=reach_mm][data-value="80"]');
    await browser.click('[data-do=pin]');
    await browser.evaluate("document.querySelector('.es-dialog textarea').value = 'Access at 80?'");
    await browser.click('[data-do=save]');
    await browser.wait("document.querySelector('.es-studio [data-el=count]')?.textContent === '1'");
    await browser.evaluate('location.reload()');
    await browser.wait("document.querySelector('.es-studio [data-el=outcome]')?.dataset.verdict === 'reject'");
    await browser.click('.es-toolbox > summary');
    await browser.click('[data-do=questions]');
    await browser.click('.es-pins [data-index="0"]');
    await browser.click('[data-do=restore]');
    await browser.wait("document.querySelector('.es-studio [data-el=outcome]').dataset.verdict === 'compare'");
    if (scriptedTest) {
      await browser.click('.es-toolbox > summary');
      await browser.click('[data-do=questions]');
      await browser.click('.es-pins [data-index="0"]');
      await browser.click('[data-do=ask]');
      await browser.wait("document.querySelector('.es-toast').textContent.includes('Sent to')");
      await page.open(`/w/${pi}/${workspace}?app=pi.coding.app`);
      await browser.wait("document.querySelector('.es-transcript')?.innerText.includes('Access at 80?')");
      await browser.wait("document.body.innerText.includes('Scripted response')");
      if (process.env.STUDIO_SHOT) await browser.screenshot(process.env.STUDIO_SHOT+'.chat.png');
      await browser.click('.es-transcript button');
      await browser.wait("document.querySelector('.es-studio [data-el=outcome]')?.dataset.verdict === 'compare'");
      await browser.wait("document.querySelector('[data-el=quote]')?.textContent === 'Access at 80?'");
      await browser.click('[data-field=reach_mm][data-value="110"]');
      await browser.click('[data-do=return]');
      assert.equal(await browser.evaluate("document.querySelector('[data-el=outcome]').dataset.verdict"), 'compare');
      assert.equal(await browser.evaluate("location.href.includes('Access')"), false);
      if (process.env.STUDIO_SHOT) await browser.screenshot(process.env.STUDIO_SHOT+'.return.png');
    }
    // The original 80 mm pin is still #1. A second question opens an independent comparison.
    await page.open(path);
    await browser.wait("document.querySelector('.es-studio [data-el=count]')?.textContent === '1'");
    await browser.click('[data-field=reach_mm][data-value="110"]');
    await browser.click('[data-do=pin]');
    await browser.evaluate("document.querySelector('.es-dialog textarea').value='Keep 110? <img>'");
    await browser.click('[data-do=save]');
    await browser.wait("document.querySelector('.es-studio [data-el=count]')?.textContent==='2'");
    await browser.click('[data-do=compare]');
    await browser.wait("document.querySelectorAll('.es-sides .es-machine .es-chosen').length===2");
    assert.equal(await browser.evaluate("document.querySelectorAll('.es-diff [data-changed=true]').length"),2);
    await browser.click('[data-pair=swap]');
    await browser.click('[data-pair=fields]');
    await browser.wait("document.querySelector('.es-change').innerText.includes('110 mm → 80 mm')");
    if (process.env.STUDIO_SHOT) await browser.screenshot(process.env.STUDIO_SHOT+'.compare.png');
    await browser.click('[data-pair=write]');
    await browser.evaluate("document.querySelector('.es-explore textarea').value='Measure first <b>not approval</b>'");
    await browser.click('[data-pair=save]');
    await browser.wait("document.querySelector('.es-notes article p')?.textContent==='Measure first <b>not approval</b>'");
    assert.equal(await browser.evaluate("!!document.querySelector('.es-notes article p b')"),false);
    await browser.evaluate('location.reload()');
    await browser.wait("document.querySelector('.es-studio [data-el=count]')?.textContent==='2'");
    await browser.click('[data-do=compare]');
    await browser.click('[data-pair=book]');
    await browser.wait("document.querySelectorAll('.es-notes article').length===1");
    if (process.env.STUDIO_SHOT) await browser.screenshot(process.env.STUDIO_SHOT+'.notes.png');
    await browser.click('.es-notes article button');
    await browser.wait("document.querySelector('.es-change').innerText.includes('110 mm → 80 mm')");
    await browser.click('[data-pair=A]');
    await browser.wait("document.querySelector('[data-el=quote]')?.textContent==='Keep 110? <img>'");
    assert.equal(await browser.evaluate("document.querySelector('[data-el=outcome]').dataset.verdict"),'reject');
    // The first saved scene is not necessarily the one the reader left open.
    await server.host.root(async ctx => {
      const ref = await ctx.get(Review.contract, { workspace, thing });
      for (const id of ['model-03', 'model-09']) {
        await ref.publishScene!(JSON.stringify({
          schema: 'workshop-scene/1', id, title: id, revision: 'r1',
          parts: [{ id: 'base', label: 'Base', boxes: [[0, 0, 0, 20, 20, 5]] }],
        }), ctx);
      }
    }, context, { principal: page.as });
    await browser.wait("document.querySelector('[data-custom-scene=model-09]')");
    await browser.click('[data-custom-scene=model-09]');
    const resumed = `document.querySelector('[data-custom-scene=model-09][aria-pressed=true]') &&
      document.querySelector('[data-el=sceneView]:not([hidden]) h2')?.textContent.includes('model-09')`;
    await browser.wait(resumed);
    await browser.evaluate('location.reload()');
    await browser.wait(resumed);
    await browser.click('[data-do=memory]');
    await browser.wait("document.querySelector('[data-el=sceneView]').hidden");
    await browser.click('[data-do=review]');
    await browser.wait(resumed);
    await browser.click('.es-toolbox > summary');
    await browser.click('[data-do=questions]');
    await browser.click('.es-pins [data-index="0"]');
    await browser.click('[data-do=restore]');
    await browser.wait("document.querySelector('[data-el=caddySheet]:not([hidden]) [data-el=quote]')?.textContent === 'Access at 80?'");
    assert.deepEqual(browser.errors, []);
  } finally {
    await page.close(context);
  }
});
