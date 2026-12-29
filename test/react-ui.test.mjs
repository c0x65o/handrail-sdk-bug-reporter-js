import assert from "node:assert/strict";
import { test } from "node:test";

process.env.NODE_ENV = "test";
const { createElement } = await import("react");
const { act, create } = await import("react-test-renderer");
const {
  HandrailBugReporterButton,
  HandrailBugReporterDialog,
  HandrailBugReporterProvider,
} = await import("@handrail/bug-reporter/react");

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function renderedText(node) {
  if (Array.isArray(node)) return node.map(renderedText).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  return node && typeof node === "object" ? renderedText(node.children || []) : "";
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const reporterPolicy = {
  schema_version: 1,
  project_id: "project-123",
  environment: "staging",
  reporter: { identity_verified: true, access_level: "user", role: "contributor" },
  ask_options: [],
  automation_policy: {
    schema_version: 3,
    automatic_fix_max_risk: "high",
    production_max_risk_by_impact: {
      critical: "moderate",
      high: "low",
      moderate: "none",
      low: "none",
    },
  },
  reporter_notifications: {
    available: true,
    recipient_hint: "j***@example.com",
    lifecycles: ["fixed"],
  },
};

function config(fetch, extra = {}) {
  return {
    apiBaseUrl: "https://handrail.example/api",
    projectId: "project-123",
    environment: "staging",
    reportToken: "public-token",
    applicationSessionTokenProvider: () => "current-session",
    allowScreenshots: true,
    fetch,
    ...extra,
  };
}

function renderInsideProvider(child, providerProps = {}) {
  return createElement(
    HandrailBugReporterProvider,
    {
      config: config(async () => jsonResponse(reporterPolicy)),
      loadPolicyOnMount: false,
      ...providerProps,
    },
    child,
  );
}

function trackedBug(id, archived = false) {
  return {
    id,
    title: `Bug ${id}`,
    severity: "sev3",
    environment: "staging",
    status: "reported",
    status_group: "in_progress",
    reported_app_version: "1.2.3",
    reported_app_flavor: null,
    reported_route: "/checkout",
    status_rollup: {
      stage: "submitted",
      label: "Submitted",
      terminal: false,
      raw_status: "reported",
      workflow_state: "reported",
      environment: null,
      version: null,
      updated_at: "2026-08-13T18:00:00.000Z",
    },
    archived,
    archived_at: archived ? "2026-08-14T18:00:00.000Z" : null,
    occurrence_count: 1,
    reporter_occurrence_count: 1,
    first_reported_at: "2026-08-13T18:00:00.000Z",
    last_reported_at: "2026-08-13T18:00:00.000Z",
    created_at: "2026-08-13T18:00:00.000Z",
    updated_at: "2026-08-13T18:00:00.000Z",
    fixed_at: null,
    closed_at: null,
  };
}

function readOnlyDiagnosisJourney() {
  const keys = ["reported", "confirmed", "corrected", "checked", "released", "confirmed_resolved"];
  return {
    schema_version: 1,
    headline: "Read-only diagnosis required",
    outcome: "needs_attention",
    handling: "team_review",
    next_step: {
      kind: "read_only_runtime_diagnosis",
      label: "Read-only diagnosis required",
      summary: "The issue cannot be replayed safely. The team needs a read-only state comparison before selecting a fix.",
    },
    started_at: "2026-08-13T18:00:00.000Z",
    completed_at: null,
    total_duration_ms: null,
    verification_method: "source_code_audit",
    verification_label: "Application source review",
    release_environment: null,
    fixed_version: null,
    released_version: null,
    automatic_fix_authorized: false,
    automatic_delivery_authorized: false,
    approval_required: false,
    milestones: keys.map((key, index) => ({
      key,
      label: index === 1 ? "Read-only diagnosis required" : ["Reported", "Confirmed", "Corrected", "Safety checked", "Released", "Confirmed resolved"][index],
      state: index === 0 ? "complete" : index === 1 ? "stopped" : "upcoming",
      started_at: index === 0 ? "2026-08-13T18:00:00.000Z" : null,
      completed_at: index === 0 ? "2026-08-13T18:00:00.000Z" : null,
      duration_ms: index === 0 ? 0 : null,
    })),
  };
}

test("the packaged UI is opt-in and the launcher mounts a separate dialog", async () => {
  let renderer;
  await act(async () => {
    renderer = create(renderInsideProvider(
      createElement(HandrailBugReporterButton, { label: "Send bug" }),
    ));
  });

  assert.equal(renderer.root.findAllByProps({ role: "dialog" }).length, 0);
  const launcher = renderer.root.findByProps({ "aria-haspopup": "dialog" });
  assert.equal(launcher.props["aria-expanded"], false);
  assert.equal(launcher.props.style["--handrail-bug-accent"], "light-dark(#2563eb, #78a9ff)");
  assert.equal(launcher.props.style.background, "var(--handrail-bug-accent)");

  await act(async () => launcher.props.onClick());
  assert.equal(renderer.root.findAllByProps({ role: "dialog" }).length, 1);
  assert.equal(renderer.root.findByProps({ "aria-haspopup": "dialog" }).props["aria-expanded"], true);
  const overlay = renderer.root.findByProps({ "data-handrail-bug-reporter": "overlay" });
  assert.equal(overlay.props["data-theme"], "auto");
  assert.equal(overlay.props.style.colorScheme, "inherit");
  assert.equal(overlay.props.style["--handrail-bug-accent"], "light-dark(#2563eb, #78a9ff)");
  assert.equal(overlay.props.style["--handrail-bug-warning-text"], "light-dark(#b54708, #fbc46d)");
  assert.equal(overlay.props.style["--handrail-bug-info-text"], "light-dark(#175cd3, #a7c7ff)");
  assert.match(overlay.props.style["--handrail-bug-font-family"], /Segoe UI/u);
  const dialogCss = renderer.root.findByType("style").children.join("");
  assert.match(dialogCss, /button \{\s+appearance: none;/u);
  assert.match(dialogCss, /:focus-visible \{\s+outline: 2px solid var\(--handrail-bug-accent\) !important;/u);
  assert.match(dialogCss, /data-handrail-bug-report-form/u);
  const historySwitch = renderer.root.findByProps({ "data-handrail-bug-view-switch": "history" });
  assert.equal(historySwitch.props.style.WebkitAppearance, "none");
  assert.equal(historySwitch.props.style.color, "var(--handrail-bug-text)");
  assert.equal(historySwitch.props.style.background, "var(--handrail-bug-surface)");

  await act(async () => renderer.root.findByProps({ "aria-label": "Close bug reporter" }).props.onClick());
  assert.equal(renderer.root.findAllByProps({ role: "dialog" }).length, 0);
  await act(async () => renderer.unmount());
});

test("opening the dialog retries unavailable policy once per open cycle", async () => {
  let policyRequests = 0;
  const reporterConfig = config(async (url) => {
    if (!String(url).includes("/policy")) {
      return jsonResponse({ bugs: [], next_cursor: null, total: 0 });
    }
    policyRequests += 1;
    return policyRequests < 3
      ? jsonResponse({ error: "identity is not ready" }, 401)
      : jsonResponse(reporterPolicy);
  });
  const tree = (open) => createElement(
    HandrailBugReporterProvider,
    { config: reporterConfig },
    createElement(HandrailBugReporterDialog, {
      open,
      onClose: () => undefined,
      showHistory: false,
    }),
  );

  let renderer;
  await act(async () => { renderer = create(tree(false)); });
  assert.equal(policyRequests, 1);

  await act(async () => { renderer.update(tree(true)); });
  assert.equal(policyRequests, 2);
  assert.equal(
    renderer.root.findAllByProps({ "data-handrail-bug-access-summary": "true" }).length,
    0,
  );
  await act(async () => { await new Promise((resolve) => setImmediate(resolve)); });
  assert.equal(policyRequests, 2, "an unavailable policy must not cause a refresh loop");

  await act(async () => { renderer.update(tree(false)); });
  await act(async () => { renderer.update(tree(true)); });
  assert.equal(policyRequests, 3);
  renderer.root.findByProps({ "data-handrail-bug-access-summary": "true" });

  await act(async () => renderer.unmount());
});

test("a controlled host theme can switch the packaged UI from light to dark", async () => {
  const dialog = (themeMode) => renderInsideProvider(
    createElement(HandrailBugReporterDialog, {
      open: true,
      onClose: () => undefined,
      appearance: { themeMode },
    }),
  );
  let renderer;
  await act(async () => { renderer = create(dialog("light")); });

  let overlay = renderer.root.findByProps({ "data-handrail-bug-reporter": "overlay" });
  assert.equal(overlay.props["data-theme"], "light");
  assert.equal(overlay.props.style.colorScheme, "light");
  assert.equal(overlay.props.style["--handrail-bug-accent"], "#2563eb");
  assert.equal(overlay.props.style["--handrail-bug-surface"], "#ffffff");

  await act(async () => { renderer.update(dialog("dark")); });
  overlay = renderer.root.findByProps({ "data-handrail-bug-reporter": "overlay" });
  assert.equal(overlay.props["data-theme"], "dark");
  assert.equal(overlay.props.style.colorScheme, "dark");
  assert.equal(overlay.props.style["--handrail-bug-accent"], "#78a9ff");
  assert.equal(overlay.props.style["--handrail-bug-surface"], "#151a23");

  await act(async () => renderer.unmount());
});

test("appearance tokens, dialog semantics, focus containment, Escape, and focus restoration are wired", async () => {
  const originals = {
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
  };
  let fakeDocument;
  class MockElement {
    constructor(name) {
      this.name = name;
      this.attributes = new Map();
    }
    focus() {
      fakeDocument.activeElement = this;
    }
    getAttribute(name) {
      return this.attributes.get(name) || null;
    }
  }
  const previous = new MockElement("previous");
  const first = new MockElement("first");
  const last = new MockElement("last");
  const dialogNode = new MockElement("dialog");
  dialogNode.querySelector = () => first;
  dialogNode.querySelectorAll = () => [first, last];
  fakeDocument = { activeElement: previous };
  globalThis.document = fakeDocument;
  globalThis.HTMLElement = MockElement;
  globalThis.requestAnimationFrame = (callback) => {
    callback(0);
    return 1;
  };
  globalThis.cancelAnimationFrame = () => undefined;

  let closed = 0;
  let renderer;
  try {
    await act(async () => {
      renderer = create(
        renderInsideProvider(createElement(HandrailBugReporterDialog, {
          open: true,
          onClose: () => { closed += 1; },
          appearance: {
            themeMode: "dark",
            tokens: { accent: "#ff00aa", radius: "4px" },
            style: { "--handrail-bug-accent": "#b93815" },
          },
        })),
        { createNodeMock: (element) => element.type === "section" ? dialogNode : new MockElement(String(element.type)) },
      );
    });

    const overlay = renderer.root.findByProps({ "data-handrail-bug-reporter": "overlay" });
    assert.equal(overlay.props["data-theme"], "dark");
    assert.equal(overlay.props.style["--handrail-bug-accent"], "#b93815");
    assert.equal(overlay.props.style["--handrail-bug-radius"], "4px");
    assert.equal(overlay.props.style.colorScheme, "dark");

    const dialog = renderer.root.findByProps({ role: "dialog" });
    assert.equal(dialog.props["aria-modal"], "true");
    assert.ok(dialog.props["aria-labelledby"]);
    assert.ok(dialog.props["aria-describedby"]);
    assert.equal(dialog.props.style.width, "min(1560px, calc(100vw - 24px))");
    assert.equal(dialog.props.style.height, "min(720px, calc(100dvh - 16px))");
    assert.equal(dialog.props.style.maxHeight, "calc(100vh - 16px)");
    assert.equal(fakeDocument.activeElement, first);

    let prevented = false;
    fakeDocument.activeElement = last;
    dialog.props.onKeyDown({ key: "Tab", shiftKey: false, preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(fakeDocument.activeElement, first);

    prevented = false;
    fakeDocument.activeElement = first;
    dialog.props.onKeyDown({ key: "Tab", shiftKey: true, preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(fakeDocument.activeElement, last);

    dialog.props.onKeyDown({ key: "Escape", shiftKey: false, preventDefault: () => undefined });
    assert.equal(closed, 1);

    await act(async () => renderer.root.findByProps({ children: "Cancel" }).props.onClick());
    assert.equal(closed, 2);

    await act(async () => renderer.unmount());
    assert.equal(fakeDocument.activeElement, previous);
  } finally {
    globalThis.document = originals.document;
    globalThis.HTMLElement = originals.HTMLElement;
    globalThis.requestAnimationFrame = originals.requestAnimationFrame;
    globalThis.cancelAnimationFrame = originals.cancelAnimationFrame;
  }
});

test("the packaged form delegates upload, paste, drop, thumbnail, policy, automation, and unchecked consent", async () => {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    if (init.method === "GET") return jsonResponse(reporterPolicy);
    return jsonResponse({
      bug_id: "bug-ui-1",
      notification_subscription: {
        active: true,
        created: true,
        recipient_hint: "j***@example.com",
        subscribed_at: "2026-08-26T14:00:00.000Z",
      },
    }, 201);
  };
  let renderer;
  await act(async () => {
    renderer = create(createElement(
      HandrailBugReporterProvider,
      { config: config(fetch), initialForm: { route: "/checkout", appVersion: "1.2.3", buildNumber: "77" } },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined }),
    ));
  });

  const notification = renderer.root.findByProps({ "aria-label": "Email me when this bug is fixed" });
  assert.equal(notification.props.checked, false);
  assert.match(JSON.stringify(renderer.toJSON()), /j\*\*\*@example\.com/);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-report-layout": "true" }).length, 1);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-context": "true" }).length, 1);
  assert.equal(renderer.root.findByProps({ "data-handrail-bug-report-panel": "true" }).props.style.display, "flex");
  assert.equal(renderer.root.findByProps({ "data-handrail-bug-report-form": "true" }).props.style.flex, "1 1 auto");
  assert.equal(renderer.root.findByProps({ "data-handrail-bug-report-layout": "true" }).props.style.flex, "1 1 auto");
  assert.match(renderer.root.findByProps({ "data-handrail-bug-report-details": "true" }).props.style.gridTemplateRows, /minmax\(126px, 1\.35fr\)/u);
  assert.match(JSON.stringify(renderer.toJSON()), /Attached context/);
  assert.match(JSON.stringify(renderer.toJSON()), /staging/);
  assert.match(JSON.stringify(renderer.toJSON()), /\/checkout/);
  assert.match(JSON.stringify(renderer.toJSON()), /1\.2\.3/);
  assert.equal(renderer.root.findAllByProps({ children: "Build" }).length, 0);

  const inputs = renderer.root.findAll((node) => node.type === "input");
  const title = inputs.find((node) => node.props.placeholder === "What is broken?");
  const details = renderer.root.findByProps({ placeholder: "Describe what you expected and what happened instead. You can paste a screenshot here." });
  const reproducer = renderer.root.findByProps({ placeholder: "1. Open…  2. Click…  3. See…" });
  assert.equal(details.props.style.height, "100%");
  assert.equal(reproducer.props.style.height, "100%");
  assert.equal(renderer.root.findByProps({ "aria-label": "Add screenshots or ZIP files" }).props.style.minHeight, 104);
  await act(async () => {
    title.props.onChange({ target: { value: "Checkout is blocked" } });
    details.props.onChange({ target: { value: "Continue does not respond." } });
    reproducer.props.onChange({ target: { value: "1. Open checkout. 2. Click Continue." } });
  });

  const invalidFileInput = renderer.root.findByProps({ "aria-label": "Attach screenshots or ZIP files" });
  assert.equal(invalidFileInput.props.hidden, true);
  assert.equal(renderer.root.findAllByProps({ "aria-label": "Add screenshots or ZIP files" }).length, 1);
  await act(async () => invalidFileInput.props.onChange({
    target: { files: [{ type: "image/gif", name: "bad.gif" }], value: "bad.gif" },
  }));
  assert.match(renderer.root.findByProps({ role: "alert" }).children.join(""), /PNG or JPEG/);

  const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
  Object.defineProperty(png, "name", { value: "checkout.png" });
  await act(async () => invalidFileInput.props.onChange({ target: { files: [png], value: "checkout.png" } }));
  assert.equal(renderer.root.findAllByProps({ children: "checkout.png" }).length, 1);
  assert.equal(renderer.root.findAllByProps({ alt: "Bug report screenshot preview" }).length, 1);
  assert.equal(renderer.root.findByProps({ alt: "Bug report screenshot preview" }).props.style.width, "100%");
  assert.equal(renderer.root.findByProps({ alt: "Bug report screenshot preview" }).props.style.height, 68);
  const previewButton = renderer.root.findByProps({ "aria-label": "View attached screenshot larger" });
  assert.equal(previewButton.props["aria-haspopup"], "dialog");
  assert.equal(previewButton.props["aria-expanded"], false);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-image-expand-affordance": "true" }).length, 1);
  assert.match(renderedText(renderer.root.findByProps({ "data-handrail-bug-image-expand-affordance": "true" })), /View/u);
  await act(async () => previewButton.props.onClick({ currentTarget: { focus() {} } }));
  assert.equal(renderer.root.findByProps({ "aria-label": "View attached screenshot larger" }).props["aria-expanded"], true);
  const lightbox = renderer.root.findByProps({ "data-handrail-bug-screenshot-lightbox": "true" });
  assert.equal(lightbox.props.role, "dialog");
  assert.equal(lightbox.props["aria-modal"], "true");
  assert.equal(renderer.root.findAllByProps({ alt: "Attached screenshot enlarged" }).length, 1);
  let previewEscapePrevented = 0;
  let previewEscapeStopped = 0;
  await act(async () => lightbox.props.onKeyDown({
    key: "Escape",
    preventDefault: () => { previewEscapePrevented += 1; },
    stopPropagation: () => { previewEscapeStopped += 1; },
  }));
  assert.equal(previewEscapePrevented, 1);
  assert.equal(previewEscapeStopped, 1);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-screenshot-lightbox": "true" }).length, 0);
  assert.equal(renderer.root.findAllByProps({ children: "Replace" }).length, 0);
  assert.equal(renderer.root.findAllByProps({ "aria-label": "Remove checkout.png" }).length, 1);

  const pastedPng = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
  Object.defineProperty(pastedPng, "name", { value: "clipboard.png" });
  const pasteTargets = renderer.root.findAll((node) => (
    typeof node.type === "string" && typeof node.props.onPaste === "function"
  ));
  assert.equal(pasteTargets.length, 1, "paste should be handled at one form boundary");
  let prevented = 0;
  await act(async () => pasteTargets[0].props.onPaste({
    clipboardData: {
      items: [{ kind: "file", type: "image/png", getAsFile: () => pastedPng }],
    },
    preventDefault: () => { prevented += 1; },
  }));
  assert.equal(prevented, 1);
  assert.equal(renderer.root.findAllByProps({ children: "clipboard.png" }).length, 1);
  assert.equal(renderer.root.findAllByProps({ children: "checkout.png" }).length, 1);

  const droppedPng = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" });
  Object.defineProperty(droppedPng, "name", { value: "dropped.png" });
  const dropzone = renderer.root.findByProps({ "data-handrail-bug-screenshot-dropzone": "true" });
  let dragPrevented = 0;
  const dragData = { types: ["Files"], files: [droppedPng], dropEffect: "none" };
  await act(async () => dropzone.props.onDragOver({
    dataTransfer: dragData,
    preventDefault: () => { dragPrevented += 1; },
  }));
  await act(async () => dropzone.props.onDrop({
    dataTransfer: dragData,
    preventDefault: () => { dragPrevented += 1; },
  }));
  assert.equal(dragPrevented, 2);
  assert.equal(dragData.dropEffect, "copy");
  assert.equal(renderer.root.findAllByProps({ children: "dropped.png" }).length, 1);
  assert.equal(renderer.root.findAllByProps({ children: "clipboard.png" }).length, 1);

  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-automation-policy": "true" }).length, 1);
  renderer.root.findByProps({ "data-handrail-bug-access-summary": "true" });
  assert.match(renderedText(renderer.toJSON()), /Your access/u);
  assert.match(renderedText(renderer.toJSON()), /Contributor/u);
  assert.match(renderedText(renderer.toJSON()), /Automatic repair: up to high change risk/u);
  assert.match(renderedText(renderer.toJSON()), /Production eligibility for verified Moderate impact: not automatic/u);
  await act(async () => renderer.root.findByProps({ "aria-label": "Email me when this bug is fixed" }).props.onChange({ target: { checked: true } }));
  assert.equal(renderer.root.findByProps({ "aria-label": "Email me when this bug is fixed" }).props.checked, true);
  const severity = renderer.root.findByProps({ "aria-label": "Bug severity" });
  assert.equal(severity.props.value, "moderate");
  assert.deepEqual(
    severity.findAllByType("option").map((option) => [option.props.children, option.props.value]),
    [
      ["Critical", "critical"],
      ["High", "high"],
      ["Moderate", "moderate"],
      ["Low", "low"],
    ],
  );
  await act(async () => severity.props.onChange({ target: { value: "high" } }));
  assert.match(renderedText(renderer.toJSON()), /Production eligibility for verified High impact: up to low change risk/u);

  const reportForm = renderer.root.findAll((node) => node.type === "form")[0];
  await act(async () => reportForm.props.onSubmit({ preventDefault: () => undefined }));

  const submitRequest = requests.find((request) => request.init.method === "POST" && !request.url.includes("/subscription"));
  const submitted = JSON.parse(submitRequest.init.body);
  assert.equal(submitted.title, "Checkout is blocked");
  assert.equal(submitted.description, "Continue does not respond.");
  assert.equal(submitted.reproducer, "1. Open checkout. 2. Click Continue.");
  assert.equal(submitted.screenshot_mime_type, "image/png");
  assert.equal(submitted.screenshot_filename, "checkout.png");
  assert.deepEqual(submitted.attachments.map(file => file.filename), ["clipboard.png", "dropped.png"]);
  assert.equal(submitted.severity, "high");
  assert.equal(submitted.automation_requests, undefined);
  assert.deepEqual(submitted.reporter_notification, {
    notify_on_resolution: true,
    consent_version: "v1",
  });
  assert.equal(requests.some((request) => request.url.includes("/subscription")), false);
  const success = renderer.root.findByProps({ "data-handrail-bug-submission-success": "true" });
  assert.ok(success);
  assert.equal(renderer.root.findAllByProps({ children: "Thanks for submitting this bug" }).length, 1);
  assert.equal(renderer.root.findAll((node) => (
    node.children.join("") === "Email updates are enabled for j***@example.com."
  )).length, 1);
  assert.equal(renderer.root.findAllByProps({ placeholder: "What is broken?" }).length, 0);
  assert.equal(renderer.root.findAll((node) => node.type === "textarea").length, 0);

  await act(async () => renderer.root.findByProps({ children: "Report another bug" }).props.onClick());
  assert.equal(renderer.root.findByProps({ placeholder: "What is broken?" }).props.value, "");
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-submission-success": "true" }).length, 0);
  await act(async () => renderer.unmount());
});

test("the packaged form keeps the verified role visible without automation thresholds", async () => {
  const roleOnlyPolicy = {
    ...reporterPolicy,
    reporter: { identity_verified: true, access_level: "full_access", role: "maintainer" },
    automation_policy: undefined,
    reporter_notifications: { available: false, recipient_hint: null, lifecycles: ["fixed"] },
  };
  let renderer;
  await act(async () => {
    renderer = create(createElement(
      HandrailBugReporterProvider,
      { config: config(async () => jsonResponse(roleOnlyPolicy)) },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined }),
    ));
  });

  renderer.root.findByProps({ "data-handrail-bug-access-summary": "true" });
  assert.match(renderedText(renderer.toJSON()), /Maintainer/u);
  assert.doesNotMatch(renderedText(renderer.toJSON()), /Automatic repair:/u);
  await act(async () => renderer.unmount());
});

test("a notification failure still shows a thank-you screen and clearly confirms the bug was saved", async () => {
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    if (init.method === "GET") return jsonResponse(reporterPolicy);
    return jsonResponse({
      bug_id: "bug-ui-warning",
      reporter_identity: { verification_result: false },
      notification_subscription: null,
      intake_warnings: [{
        code: "feedback_notification_subscription_failed",
        message: "The report was accepted, but update notifications could not be enabled.",
      }],
    }, 201);
  };
  let renderer;
  await act(async () => {
    renderer = create(createElement(
      HandrailBugReporterProvider,
      { config: config(fetch) },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined }),
    ));
  });

  await act(async () => {
    renderer.root.findByProps({ placeholder: "What is broken?" }).props.onChange({
      target: { value: "Saved but notification failed" },
    });
    renderer.root.findByProps({ placeholder: "Describe what you expected and what happened instead. You can paste a screenshot here." }).props.onChange({
      target: { value: "The report must remain successful." },
    });
    renderer.root.findByProps({ "aria-label": "Email me when this bug is fixed" }).props.onChange({
      target: { checked: true },
    });
  });
  await act(async () => renderer.root.find((node) => node.type === "form").props.onSubmit({
    preventDefault: () => undefined,
  }));

  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-submission-success": "true" }).length, 1);
  assert.match(renderer.root.findByProps({ role: "alert" }).children.join(""), /bug is saved/i);
  assert.match(renderedText(renderer.toJSON()), /couldn’t verify your account/);
  assert.match(renderedText(renderer.toJSON()), /Sign in and submit a new report/);
  assert.doesNotMatch(renderedText(renderer.toJSON()), /Check for questions|follow its progress/);
  assert.equal(requests.some((request) => request.url.includes("/subscription")), false);
  assert.equal(renderer.root.findAllByProps({ placeholder: "What is broken?" }).length, 0);
  await act(async () => renderer.unmount());
});

test("the packaged form hides notification consent without a Known User email", async () => {
  const unavailablePolicy = {
    ...reporterPolicy,
    reporter_notifications: {
      available: false,
      recipient_hint: null,
      lifecycles: ["fixed"],
    },
  };
  let renderer;
  await act(async () => {
    renderer = create(createElement(
      HandrailBugReporterProvider,
      { config: config(async () => jsonResponse(unavailablePolicy)) },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined }),
    ));
  });

  assert.equal(renderer.root.findAllByProps({ "aria-label": "Email me when this bug is fixed" }).length, 0);
  assert.equal(renderer.root.findAllByProps({ type: "email" }).length, 0);
  await act(async () => renderer.unmount());
});

test("closed report receipts do not promise a pending fix or release", async () => {
  const base = trackedBug("cancelled");
  const journey = readOnlyDiagnosisJourney();
  const bug = { ...base, status: "closed", status_group: "closed",
    status_rollup: { ...base.status_rollup, stage: "closed", terminal: true, label: "Closed — not actionable" },
    resolution_journey: { ...journey, headline: "Closed — not actionable", outcome: "closed", next_step: null,
      verification_label: null, automatic_fix_authorized: false, automatic_delivery_authorized: false,
      fixed_version: null, released_version: null,
      milestones: journey.milestones.map(m => ({ ...m, state: m.key === "reported" ? "complete" : "stopped" })) } };
  let renderer;
  await act(async () => {
    renderer = create(createElement(HandrailBugReporterProvider,
      { config: config(async () => jsonResponse({ contract_version: "v1", bugs: [bug],
        summary: { total: 1, needs_attention: 0, in_progress: 0, closed: 1, not_reproduced: 0 },
        query: { search: null, status_group: null, sort: "newest", visibility: "active" },
        pagination: { limit: 20, filtered_count: 1, has_more: false, next_cursor: null } })), loadPolicyOnMount: false },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined })));
  });
  await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
  await act(async () => renderer.root.findByProps({ "data-handrail-bug-view-switch": "history" }).props.onClick());
  await act(async () => renderer.root.findByProps({ "aria-label": "View Bug cancelled" }).props.onClick());
  const text = renderedText(renderer.root);
  assert.match(text, /Closed — not actionable/);
  assert.match(text, /Stopped/);
  assert.match(text, /No further automated work is planned/);
  assert.match(text, /None recorded/);
  assert.doesNotMatch(text, /Paused|Pending|Team review|as this report progresses/);
  await act(async () => renderer.unmount());
});

test("My bugs uses the provider history, filters, and individual archive and restore actions", async () => {
  const requests = [];
  let archived = false;
  const fetch = async (url, init) => {
    const request = { url: String(url), method: init.method };
    requests.push(request);
    if (init.method === "PUT") {
      archived = true;
      return jsonResponse({ contract_version: "v1", bug_id: "bug-1", archived: true, archived_at: "2026-08-26T14:00:00.000Z" });
    }
    if (init.method === "DELETE") {
      archived = false;
      return jsonResponse({ contract_version: "v1", bug_id: "bug-1", archived: false, archived_at: null });
    }
    const closedBug = trackedBug("bug-closed");
    return jsonResponse({
      contract_version: "v1",
      bugs: [
        { ...trackedBug("bug-1", archived), resolution_journey: readOnlyDiagnosisJourney() },
        {
          ...closedBug,
          fixed_at: "2026-08-14T18:00:00.000Z",
          status: "fixed",
          status_group: "closed",
          status_rollup: {
            ...closedBug.status_rollup,
            stage: "closed",
            label: "Closed — unverified",
            terminal: true,
            raw_status: "fixed",
            workflow_state: "fixed",
          },
        },
      ],
      summary: { total: 2, needs_attention: 0, in_progress: 1, closed: 1, not_reproduced: 0 },
      query: { search: null, status_group: null, sort: "newest", visibility: "active" },
      pagination: { limit: 20, filtered_count: 2, has_more: false, next_cursor: null },
    });
  };
  let renderer;
  await act(async () => {
    renderer = create(createElement(
      HandrailBugReporterProvider,
      { config: config(fetch), loadPolicyOnMount: false },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined }),
    ));
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

  assert.equal(renderer.root.findByProps({ "aria-label": "2 total" }).children.join(""), "2");
  assert.equal(requests.filter((request) => request.method === "GET").length, 1);
  const myBugsTab = renderer.root.findByProps({ "data-handrail-bug-view-switch": "history" });
  await act(async () => {
    myBugsTab.props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.equal(requests.filter((request) => request.method === "GET").length, 1);
  assert.equal(renderer.root.findAllByType("article").length, 2);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-history": "true" }).length, 1);
  assert.equal(renderer.root.findByProps({ "aria-label": "Filter bugs by status" }).props.role, "group");
  assert.equal(renderer.root.findByProps({ role: "dialog" }).props.style.height, "min(720px, calc(100dvh - 16px))");
  assert.equal(renderer.root.findByProps({ role: "table" }).props["aria-label"], "Reported bugs");
  const historyHeaders = renderer.root.findAllByProps({ role: "columnheader" }).map((node) => node.children.join(""));
  assert.deepEqual(historyHeaders, ["Issue", "Resolution progress", "Impact", "Reported", "Action"]);
  assert.ok(historyHeaders.includes("Impact"));
  assert.equal(historyHeaders.includes("App version"), false);
  assert.equal(historyHeaders.includes("Date"), false);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-history-row": "true" }).length, 2);
  assert.equal(renderer.root.findAll((node) => node.props["data-handrail-bug-journey-milestone"]).length, 7);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-resolution-progress": "true" }).length, 2);
  assert.ok(renderer.root.findAllByType("span").some((node) => (
    /^Updated .+ ago$/u.test(node.children.join(""))
  )));
  assert.equal(renderer.root.findByType("h2").children.join(""), "My bug reports");
  const reportSwitch = renderer.root.findByProps({ "data-handrail-bug-view-switch": "report" });
  assert.equal(reportSwitch.props.style.color, "var(--handrail-bug-accent-text)");
  assert.equal(reportSwitch.props.style.background, "var(--handrail-bug-accent)");
  const visibilityButtons = renderer.root.findByProps({ "aria-label": "Bug history visibility" }).findAllByType("button");
  assert.equal(visibilityButtons[0].props.style.color, "var(--handrail-bug-accent)");
  assert.equal(visibilityButtons[1].props.style.color, "var(--handrail-bug-muted-text)");
  assert.equal(renderer.root.findAllByProps({ children: "Filters" }).length, 0);
  assert.equal(renderer.root.findAllByProps({ children: "Close" }).length, 0);
  const viewButton = renderer.root.findByProps({ "aria-label": "View Bug bug-1" });
  const withoutJourney = renderer.root.findAllByProps({ "data-handrail-bug-history-row": "true" })[1];
  assert.match(renderedText(withoutJourney), /Closed — unverified/);
  assert.doesNotMatch(renderedText(withoutJourney), /Confirmed resolved|Safety checked|Released/);
  const archiveButton = renderer.root.findByProps({ "aria-label": "Archive Bug bug-1" });
  assert.equal(viewButton.props.style.background, "transparent");
  assert.equal(archiveButton.props.style.background, "transparent");
  assert.equal(viewButton.props.style.border, 0);
  assert.equal(archiveButton.props.style.border, 0);
  assert.equal(renderer.root.findAllByProps({ children: "Clear closed (1)" }).length, 0);
  await act(async () => viewButton.props.onClick());
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-history-detail": "true" }).length, 1);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-resolution-receipt": "true" }).length, 1);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-next-step": "true" }).length, 1);
  assert.match(renderedText(renderer.root.findByProps({ "data-handrail-bug-next-step": "true" })), /read-only state comparison/i);
  assert.equal(renderer.root.findAll((node) => node.props["data-handrail-bug-journey-milestone"]).length, 7);
  const detailLabels = renderer.root.findByProps({ "data-handrail-bug-history-detail": "true" })
    .findAllByType("strong").map((node) => node.children.join(""));
  assert.ok(detailLabels.includes("Total time"));
  assert.ok(detailLabels.includes("Handling"));
  assert.ok(detailLabels.includes("Environment"));
  assert.ok(detailLabels.includes("Released version"));
  assert.ok(detailLabels.includes("Reference"));
  assert.deepEqual(renderer.root.findByProps({ "aria-label": "Bug history visibility" }).findAllByType("button").map((button) => button.children.join("")), ["Active", "Archived"]);

  await act(async () => {
    renderer.root.findByProps({ "aria-label": "Bug history visibility" }).findAllByType("button")[1].props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const archivedOverview = renderer.root.findByProps({ "data-handrail-bug-history-overview": "true" });
  assert.deepEqual(
    archivedOverview.findAllByType("button").map(renderedText),
    ["All 2", "Needs attention 0", "Working 1", "Closed 1", "Could not confirm 0"],
  );
  assert.equal(archivedOverview.findAllByType("strong").length, 0);
  await act(async () => {
    renderer.root.findByProps({ "aria-label": "Bug history visibility" }).findAllByType("button")[0].props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  await act(async () => renderer.root.findByProps({ "aria-label": "Archive Bug bug-1" }).props.onClick());
  assert.equal(archived, true);
  await act(async () => renderer.root.findByProps({ "aria-label": "Restore Bug bug-1" }).props.onClick());
  assert.equal(archived, false);

  const search = renderer.root.findByProps({ "aria-label": "Search my bugs" });
  await act(async () => search.props.onChange({ target: { value: "checkout" } }));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 350)));
  assert.ok(requests.some((request) => request.url.includes("search=checkout")));

  assert.equal(requests.some((request) => request.method === "POST" && request.url.includes("archive-closed")), false);
  assert.ok(requests.some((request) => request.method === "PUT"));
  assert.ok(requests.some((request) => request.method === "DELETE"));
  await act(async () => renderer.unmount());
});

test("a submitted bug marks loaded tracking stale and refreshes it when My bugs opens", async () => {
  const bugs = [trackedBug("bug-existing")];
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: String(url), method: init.method });
    if (init.method === "POST") {
      bugs.unshift(trackedBug("bug-new"));
      return jsonResponse({ bug_id: "bug-new", reporter_identity: { verification_result: true } }, 201);
    }
    return jsonResponse({
      contract_version: "v1",
      bugs: [...bugs],
      summary: {
        total: bugs.length,
        needs_attention: 0,
        in_progress: bugs.length,
        closed: 0,
        not_reproduced: 0,
      },
      query: {
        search: null,
        status_group: null,
        sort: "newest",
        visibility: "active",
      },
      pagination: {
        limit: 20,
        filtered_count: bugs.length,
        has_more: false,
        next_cursor: null,
      },
    });
  };

  let renderer;
  await act(async () => {
    renderer = create(createElement(
      HandrailBugReporterProvider,
      { config: config(fetch), loadPolicyOnMount: false },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined }),
    ));
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  await act(async () => {
    renderer.root.findByProps({ "data-handrail-bug-view-switch": "history" }).props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-history-row": "true" }).length, 1);

  await act(async () => renderer.root.findByProps({ "data-handrail-bug-view-switch": "report" }).props.onClick());
  await act(async () => {
    renderer.root.findByProps({ placeholder: "What is broken?" }).props.onChange({
      target: { value: "New bug" },
    });
    renderer.root.findByProps({
      placeholder: "Describe what you expected and what happened instead. You can paste a screenshot here.",
    }).props.onChange({ target: { value: "The new bug should appear in tracking." } });
  });
  await act(async () => renderer.root.findByType("form").props.onSubmit({ preventDefault() {} }));
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-submission-success": "true" }).length, 1);

  await act(async () => {
    renderer.root.findByProps({ children: "Check for questions" }).props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  assert.equal(requests.filter((request) => request.method === "GET").length, 2);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-history-row": "true" }).length, 2);
  assert.equal(renderer.root.findAllByProps({ "aria-label": "View Bug bug-new" }).length, 1);
  await act(async () => renderer.unmount());
});

test("My bugs refreshes every 15 seconds while the history tab stays open", async () => {
  let listCalls = 0;
  let releasePoll;
  let holdPoll = false;
  const fetch = async () => {
    if (holdPoll) await new Promise((resolve) => { releasePoll = resolve; });
    listCalls += 1;
    const bug = trackedBug(`poll-${listCalls}`);
    return jsonResponse({
      contract_version: "v1",
      bugs: [bug],
      summary: {
        total: 1,
        needs_attention: 0,
        in_progress: 1,
        closed: 0,
        not_reproduced: 0,
      },
      query: {
        search: null,
        status_group: null,
        sort: "newest",
        visibility: "active",
      },
      pagination: {
        limit: 20,
        filtered_count: 1,
        has_more: false,
        next_cursor: null,
      },
    });
  };

  let renderer;
  await act(async () => {
    renderer = create(createElement(
      HandrailBugReporterProvider,
      { config: config(fetch), loadPolicyOnMount: false },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined }),
    ));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  let intervalCallback;
  let intervalDelay;
  let intervalCleared = false;
  globalThis.setInterval = (callback, delay) => {
    intervalCallback = callback;
    intervalDelay = delay;
    return 15_000;
  };
  globalThis.clearInterval = (interval) => {
    if (interval === 15_000) intervalCleared = true;
  };

  try {
    await act(async () => renderer.root.findByProps({ "data-handrail-bug-view-switch": "history" }).props.onClick());
    assert.equal(intervalDelay, 15_000);
    assert.equal(typeof intervalCallback, "function");
    const callsBeforePoll = listCalls;

    holdPoll = true;
    await act(async () => { intervalCallback(); });
    assert.equal(renderer.root.findAllByProps({ "aria-label": `View Bug poll-${listCalls}` }).length, 1,
      "background refresh must keep the current row mounted");
    await act(async () => { releasePoll(); });
    holdPoll = false;

    assert.equal(listCalls, callsBeforePoll + 1);
    assert.equal(renderer.root.findAllByProps({ "aria-label": `View Bug poll-${listCalls}` }).length, 1);
    const view = renderer.root.findByProps({ "aria-label": `View Bug poll-${listCalls}` });
    await act(async () => view.props.onClick());
    const callsWhileReading = listCalls;
    await act(async () => { intervalCallback(); });
    assert.equal(listCalls, callsWhileReading, "polling pauses while reading a request");
    assert.equal(renderer.root.findByProps({ "aria-label": `View Bug poll-${listCalls}` }).props["aria-expanded"], true);
    await act(async () => renderer.root.findByProps({ "data-handrail-bug-view-switch": "report" }).props.onClick());
    assert.equal(intervalCleared, true);
  } finally {
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
    await act(async () => renderer.unmount());
  }
});

test('packaged Mine/All users control needs verified opt-in and shared rows have no mutations', async () => {
  let allowed = true;
  const fetch = async url => String(url).includes('/policy')
    ? jsonResponse({ ...reporterPolicy, history: { all_users: allowed } })
    : jsonResponse({ contract_version: 'v1', bugs: String(url).includes('audience=all') ? [{ ...trackedBug('shared'), is_owner: false }] : [], pagination: { limit: 20, has_more: false, next_cursor: null } });
  let renderer;
  await act(async () => { renderer = create(renderInsideProvider(createElement(HandrailBugReporterDialog, { open: true, onClose() {} }), { config: config(fetch), loadPolicyOnMount: true, sessionKey: 'alice' })); });
  await act(async () => new Promise(resolve => setTimeout(resolve, 10)));
  await act(async () => renderer.root.findByProps({ 'data-handrail-bug-view-switch': 'history' }).props.onClick());
  const all = renderer.root.findAllByType('button').find(button => button.children.join('') === 'All users');
  assert.ok(all); await act(async () => { all.props.onClick(); await new Promise(resolve => setTimeout(resolve, 10)); });
  assert.equal(renderer.root.findAllByProps({ 'aria-label': 'Archive Bug shared' }).length, 0);
  assert.equal(renderer.root.findAllByProps({ 'aria-label': 'View Bug shared' }).length, 1);
  allowed = false;
  await act(async () => { renderer.unmount(); });
});

function questionBug(id, request) {
  const base = trackedBug(id);
  const journey = readOnlyDiagnosisJourney();
  return {
    ...base,
    status: "needs_attention",
    status_group: "needs_attention",
    status_rollup: {
      ...base.status_rollup,
      stage: "needs_attention",
      label: "Needs your input",
      raw_status: "needs_attention",
    },
    resolution_journey: {
      ...journey,
      headline: "Needs your input",
      next_step: {
        kind: "owner_decision",
        label: "Answer the team's question",
        summary: request?.question || "Answer the question.",
      },
    },
    information_request: request,
  };
}

function artistQuestion(overrides = {}) {
  return {
    id: "rfi-1",
    current_behavior: "Artists can already be assigned from the event's Lineup tab.",
    question: "Where were you trying to assign the artist?",
    options: ["From the event's Lineup tab", "From the artist's profile", "Somewhere else"],
    allows_written_answer: true,
    asked_at: "2026-11-18T15:00:00.000Z",
    response_allowed: true,
    ...overrides,
  };
}

function questionHistoryPage(bugs) {
  return {
    contract_version: "v1",
    bugs,
    summary: { total: bugs.length, needs_attention: bugs.length, in_progress: 0, closed: 0, not_reproduced: 0 },
    query: { search: null, status_group: null, sort: "newest", visibility: "active" },
    pagination: { limit: 20, filtered_count: bugs.length, has_more: false, next_cursor: null },
  };
}

async function openQuestionHistory(fetch, beforeHistory = () => undefined, loadPolicyOnMount = false) {
  let renderer;
  await act(async () => {
    renderer = create(createElement(
      HandrailBugReporterProvider,
      { config: config(fetch), loadPolicyOnMount },
      createElement(HandrailBugReporterDialog, { open: true, onClose: () => undefined }),
    ));
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  beforeHistory();
  await act(async () => {
    renderer.root.findByProps({ "data-handrail-bug-view-switch": "history" }).props.onClick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return renderer;
}

function sendAnswerButton(renderer) {
  return renderer.root.findByProps({ "data-handrail-bug-information-request": "true" })
    .findAllByType("button")
    .find((button) => button.props.type === "submit");
}

for (const owner of [true, false]) test(`an open information request on an ${owner ? "owner" : "authorized shared"} row can be answered`, async () => {
  const requests = [];
  let answered = false;
  const fetch = async (url, init) => {
    requests.push({ url: String(url), method: init.method, body: init.body });
    if (init.method === "POST") {
      answered = true;
      return jsonResponse({
        contract_version: "v1",
        bug_id: "bug-rfi",
        information_request_id: "rfi-1",
        answered: true,
        replayed: false,
        analysis_resumed: true,
      });
    }
    return jsonResponse(questionHistoryPage([
      answered
        ? { ...questionBug("bug-rfi", null), resolution_journey: readOnlyDiagnosisJourney() }
        : { ...questionBug("bug-rfi", artistQuestion()), is_owner: owner },
    ]));
  };
  const renderer = await openQuestionHistory(fetch);

  // Visible on the row without expanding it.
  assert.equal(renderer.root.findByProps({ "aria-label": "View Bug bug-rfi" }).props["aria-expanded"], false);
  const cards = renderer.root.findAllByProps({ "data-handrail-bug-information-request": "true" });
  assert.equal(cards.length, 1);
  const cardText = renderedText(cards[0]);
  assert.match(cardText, /Needs your input/);
  assert.match(cardText, /What it does today/);
  assert.match(cardText, /already be assigned from the event's Lineup tab/);
  assert.match(cardText, /Where were you trying to assign the artist\?/);
  assert.match(cardText, /Or write your own answer/);
  const options = renderer.root.findAll((node) => node.type === "button" && node.props["data-handrail-bug-information-option"]);
  assert.deepEqual(options.map((node) => node.props["data-handrail-bug-information-option"]), ["A", "B", "C"]);
  assert.deepEqual(options.map((node) => node.props["aria-label"]), [
    "A. From the event's Lineup tab",
    "B. From the artist's profile",
    "C. Somewhere else",
  ]);
  assert.ok(options.every((node) => node.props["aria-pressed"] === false));
  assert.equal(sendAnswerButton(renderer).props.disabled, true);

  // The read-only Next step box is replaced for this record.
  await act(async () => renderer.root.findByProps({ "aria-label": "View Bug bug-rfi" }).props.onClick());
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-resolution-receipt": "true" }).length, 1);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-next-step": "true" }).length, 0);
  await act(async () => renderer.root.findByProps({ "aria-label": "View Bug bug-rfi" }).props.onClick());

  // Single-select choices: choosing B replaces A, choosing B again clears it.
  const option = (letter) => renderer.root.find((node) => node.type === "button" && node.props["data-handrail-bug-information-option"] === letter);
  await act(async () => option("A").props.onClick());
  await act(async () => option("B").props.onClick());
  assert.equal(option("A").props["aria-pressed"], false);
  assert.equal(option("B").props["aria-pressed"], true);
  assert.equal(option("B").props.style.color, "var(--handrail-bug-accent)");
  assert.equal(sendAnswerButton(renderer).props.disabled, false);
  await act(async () => option("B").props.onClick());
  assert.equal(sendAnswerButton(renderer).props.disabled, true);

  // Whitespace is not an answer; real text enables sending.
  const textarea = () => renderer.root.findByProps({ "data-handrail-bug-information-answer": "true" });
  assert.equal(textarea().props.maxLength, 4000);
  await act(async () => textarea().props.onChange({ target: { value: "   " } }));
  assert.equal(sendAnswerButton(renderer).props.disabled, true);
  await act(async () => textarea().props.onChange({ target: { value: "I was on the artist profile on my phone." } }));
  await act(async () => option("B").props.onClick());
  assert.equal(sendAnswerButton(renderer).props.disabled, false);

  await act(async () => {
    renderer.root.findByProps({ "data-handrail-bug-information-request": "true" }).props.onSubmit({ preventDefault() {} });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const post = requests.find((request) => request.method === "POST");
  assert.match(post.url, /\/bugs\/bug-rfi\/information-requests\/rfi-1\/answer\?project_id=project-123&environment=staging/);
  assert.deepEqual(JSON.parse(post.body), {
    option: "From the artist's profile",
    answer: "I was on the artist profile on my phone.",
  });
  assert.equal(requests.at(-1).method, "GET", "history refreshes after a successful answer");
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-information-request": "true" }).length, 0);
  assert.equal(renderer.root.findAllByProps({ "aria-label": "View Bug bug-rfi" }).length, 1, "the refresh keeps the row mounted");
  assert.match(
    renderedText(renderer.root.findAll((node) => node.props.role === "status" && node.props["aria-live"] === "polite").at(-1)),
    /reviewing the report again/,
  );
  await act(async () => renderer.unmount());
});

test("answer card shows busy and inline server errors, and closed questions refresh history", async () => {
  const requests = [];
  let releaseAnswer;
  let answerResponse;
  let questionOpen = true;
  const fetch = async (url, init) => {
    requests.push({ url: String(url), method: init.method });
    if (init.method === "POST") {
      await new Promise((resolve) => { releaseAnswer = resolve; });
      return answerResponse();
    }
    return jsonResponse(questionHistoryPage([
      questionBug("bug-rfi", questionOpen ? artistQuestion({ options: [], current_behavior: null }) : null),
    ]));
  };
  const renderer = await openQuestionHistory(fetch);
  const card = () => renderer.root.findByProps({ "data-handrail-bug-information-request": "true" });
  assert.doesNotMatch(renderedText(card()), /What it does today/);
  assert.match(renderedText(card()), /Your answer/);
  assert.equal(renderer.root.findAll((node) => node.props["data-handrail-bug-information-option"]).length, 0);

  const textarea = () => renderer.root.findByProps({ "data-handrail-bug-information-answer": "true" });
  await act(async () => textarea().props.onChange({ target: { value: "It fails on the Lineup tab." } }));

  answerResponse = () => jsonResponse({ error: "Answer is too long", code: "information_request_answer_invalid" }, 400);
  await act(async () => { card().props.onSubmit({ preventDefault() {} }); });
  assert.equal(sendAnswerButton(renderer).children.join(""), "Sending…");
  assert.equal(sendAnswerButton(renderer).props.disabled, true);
  assert.equal(textarea().props.disabled, true);
  await act(async () => {
    releaseAnswer();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const inlineError = card().findByProps({ role: "alert" });
  assert.match(renderedText(inlineError), /Choose one of the answers or write your own/);
  assert.equal(textarea().props.value, "It fails on the Lineup tab.", "the draft survives a rejected answer");
  assert.equal(sendAnswerButton(renderer).children.join(""), "Send answer");
  assert.equal(sendAnswerButton(renderer).props.disabled, false);

  const getsBeforeConflict = requests.filter((request) => request.method === "GET").length;
  answerResponse = () => {
    questionOpen = false;
    return jsonResponse({ error: "Already answered", code: "information_request_already_answered" }, 409);
  };
  await act(async () => { card().props.onSubmit({ preventDefault() {} }); });
  await act(async () => {
    releaseAnswer();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  assert.equal(requests.filter((request) => request.method === "GET").length, getsBeforeConflict + 1);
  assert.equal(renderer.root.findAllByProps({ "data-handrail-bug-information-request": "true" }).length, 0);
  assert.ok(renderer.root.findAllByProps({ role: "alert" }).some((node) => /already answered/.test(renderedText(node))));
  await act(async () => renderer.unmount());
});

test("background history refresh pauses while an answer has unsent input and keeps the draft", async () => {
  let listCalls = 0;
  let secondAnswered = false;
  const fetch = async (_url, init) => {
    if (init.method === "POST") {
      secondAnswered = true;
      return jsonResponse({
        contract_version: "v1",
        bug_id: "bug-other",
        information_request_id: "rfi-other",
        answered: true,
        replayed: false,
        analysis_resumed: true,
      });
    }
    listCalls += 1;
    return jsonResponse(questionHistoryPage([
      questionBug("bug-rfi", artistQuestion()),
      questionBug("bug-other", secondAnswered ? null : artistQuestion({ id: "rfi-other" })),
    ]));
  };
  const originalSetInterval = globalThis.setInterval;
  const originalClearInterval = globalThis.clearInterval;
  let intervalCallback;
  let renderer;
  try {
    // Capture the history polling interval instead of scheduling a real one.
    renderer = await openQuestionHistory(fetch, () => {
      globalThis.setInterval = (callback) => {
        intervalCallback = callback;
        return 15_000;
      };
      globalThis.clearInterval = () => undefined;
    });
    assert.equal(typeof intervalCallback, "function");
    const cards = () => renderer.root.findAllByProps({ "data-handrail-bug-information-request": "true" });
    const option = (letter) => cards()[0].find((node) => node.type === "button" && node.props["data-handrail-bug-information-option"] === letter);
    const textarea = () => cards()[0].findByProps({ "data-handrail-bug-information-answer": "true" });
    assert.equal(cards().length, 2);

    await act(async () => textarea().props.onChange({ target: { value: "Half-typed answer" } }));
    await act(async () => option("C").props.onClick());
    const callsWithDraft = listCalls;
    await act(async () => { intervalCallback(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    assert.equal(listCalls, callsWithDraft, "polling pauses while an answer has unsent input");
    assert.equal(textarea().props.value, "Half-typed answer");

    await act(async () => textarea().props.onChange({ target: { value: "" } }));
    await act(async () => option("C").props.onClick());
    await act(async () => { intervalCallback(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    assert.equal(listCalls, callsWithDraft + 1, "polling resumes once the draft is empty");
    assert.equal(cards().length, 2);

    // Drafts are keyed by information request id: answering another bug
    // replaces every row object but keeps this half-typed answer.
    await act(async () => textarea().props.onChange({ target: { value: "Kept across refresh" } }));
    await act(async () => option("A").props.onClick());
    const otherTextarea = cards()[1].findByProps({ "data-handrail-bug-information-answer": "true" });
    await act(async () => otherTextarea.props.onChange({ target: { value: "Other answer" } }));
    const callsBeforeAnswer = listCalls;
    await act(async () => {
      cards()[1].props.onSubmit({ preventDefault() {} });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    assert.equal(listCalls, callsBeforeAnswer + 1);
    assert.equal(cards().length, 1);
    assert.equal(textarea().props.value, "Kept across refresh");
    assert.equal(option("A").props["aria-pressed"], true);
  } finally {
    globalThis.setInterval = originalSetInterval;
    globalThis.clearInterval = originalClearInterval;
    await act(async () => renderer?.unmount());
  }
});

test("collapsed shared history keeps the read-only question and answered choices", async () => {
  const active = artistQuestion({ response_allowed: false });
  const previous = artistQuestion({ id: "previous", question: "Which device?", answer: { text: "Phone" }, status: "answered" });
  const renderer = await openQuestionHistory(async () => jsonResponse(questionHistoryPage([
    { ...questionBug("shared", active), is_owner: false, information_requests: [previous, active] },
  ])));
  const cards = renderer.root.findAllByProps({ "data-handrail-bug-information-request": "true" });
  assert.equal(cards.length, 2);
  assert.match(renderedText(cards[0]), /Which device.*Phone/s);
  assert.match(renderedText(cards[1]), /The reporter has been asked/);
  assert.equal(cards.flatMap(card => card.findAllByType("textarea")).length, 0);
  await act(async () => renderer.unmount());
});

for (const audience of ["mine", "all"]) test(`administrator step in ${audience} history confirms once and refreshes`, async () => {
  let posts = 0, refreshed = false;
  const step = { kind: "administrator_correction", responsible: "administrator",
    label: "Waiting on an administrator", summary: "Enable checkout in Settings." };
  const fetch = async (url, init) => {
    if (String(url).includes("/policy")) return jsonResponse({ ...reporterPolicy, history: { all_users: true } });
    if (init.method === "POST") {
      assert.match(String(url), /\/bugs\/active\/administrator-step\/confirm\?project_id=project-123&environment=staging$/);
      assert.equal(init.body, undefined);
      assert.equal(init.headers["x-handrail-application-session-token"], "current-session");
      posts++;
      return jsonResponse({ contract_version: "v1", bug_id: "active", confirmed: true, replayed: false, confirmed_by: "administrator", check_started: true });
    }
    const shared = String(url).includes("audience=all");
    if (posts && shared === (audience === "all")) refreshed = true;
    const row = { ...questionBug("active", null), resolution_journey: null, is_owner: !shared };
    row.status_rollup.label = "Administrator action required";
    return jsonResponse(questionHistoryPage([{...row, id:"legacy", title:"Legacy bug"}, { ...row, id: "readonly", next_action: { ...step, confirmation: { allowed: false, checking: false } } },
      { ...row, id: "active", next_action: { ...step, confirmation: { allowed: !posts, checking: !!posts } } }]));
  };
  const renderer = await openQuestionHistory(fetch, undefined, true);
  if (audience === "all") await act(async () => renderer.root.findAllByType("button").find(b => renderedText(b) === "All users").props.onClick());
  const rows = () => renderer.root.findAllByProps({ "data-handrail-bug-history-row": "true" });
  const buttons = (row) => row.findAllByType("button").filter(b => renderedText(b) === "I made this change");
  assert.equal(rows()[0].findAllByProps({ "data-handrail-bug-next-step": "true" }).length, 0);
  assert.match(renderedText(rows()[1]), /Administrator action required/);
  assert.match(renderedText(rows()[1]), /Enable checkout in Settings/);
  assert.equal(buttons(rows()[1]).length, 0);
  await act(async () => rows()[2].findByProps({ "aria-label": "View Bug active" }).props.onClick());
  assert.match(renderedText(rows()[2].findByProps({ "data-handrail-bug-history-detail": "true" })), /Waiting on an administrator.*Enable checkout/s);
  const click = buttons(rows()[2])[0].props.onClick;
  await act(async () => { click(); click(); await new Promise(r => setTimeout(r, 10)); });
  assert.equal(posts, 1);
  assert.equal(refreshed, true);
  assert.equal(rows()[2].findAllByType("button").find(b => renderedText(b) === "Checking…").props.disabled, true);
  await act(async () => renderer.unmount());
});

for (const [status, code, message] of [[403, "bug_administrator_step_forbidden", /permission/],
  [409, "bug_administrator_step_not_pending", /no longer pending/], [404, "bug_history_not_found", /no longer available/]]) {
  test(`administrator confirmation displays ${code}`, async () => {
    const renderer = await openQuestionHistory(async (_url, init) => init.method === "POST"
      ? jsonResponse({code}, status)
      : jsonResponse(questionHistoryPage([{ ...trackedBug("active"), next_action: {kind:"administrator_correction",
        responsible:"administrator", label:"Update configuration", summary:"Enable checkout.", confirmation:{allowed:true, checking:false}} }])));
    await act(async () => { renderer.root.findAllByType("button").find(b => renderedText(b) === "I made this change").props.onClick();
      await new Promise(r => setTimeout(r, 10)); });
    assert.match(renderedText(renderer.root.findByProps({role:"alert"})), message);
    await act(async () => renderer.unmount());
  });
}

test("screenshot-only dialog enforces the host limit across upload, paste and drop", async () => {
  let renderer;
  await act(async () => {
    renderer = create(renderInsideProvider(createElement(HandrailBugReporterDialog, {
      open: true, onClose: () => {}, screenshotOnly: true,
    })));
  });
  const root = renderer.root;
  const input = root.findByProps({ "aria-label": "Attach screenshot" });
  assert.equal(input.props.multiple, false);
  assert.equal(input.props.accept, "image/png,image/jpeg");
  assert.match(renderedText(renderer.toJSON()), /one PNG or JPEG.*20 MiB/);
  assert.doesNotMatch(renderedText(renderer.toJSON()), /ZIP|8 files/);
  const drop = (...files) => root.findByProps({ "data-handrail-bug-screenshot-dropzone": "true" })
    .props.onDrop({ preventDefault() {}, dataTransfer: { files } });
  const image = new File(["test"], "issue.png", { type: "image/png" });
  await act(async () => drop(image, image));
  assert.match(renderedText(renderer.toJSON()), /Choose one PNG or JPEG/);
  assert.equal(input.props.disabled, false);
  await act(async () => drop(new File(["test"], "test.zip", { type: "application/zip" })));
  assert.equal(input.props.disabled, false);
  await act(async () => input.props.onChange({ target: { files: [image] } }));
  assert.equal(input.props.disabled, true);
  await act(async () => root.findByType("form").props.onPaste({
    preventDefault() {}, clipboardData: { items: [{ kind: "file", getAsFile: () => image }] },
  }));
  assert.match(renderedText(renderer.toJSON()), /Remove the current screenshot/);
  await act(async () => root.findByProps({ "aria-label": "Remove issue.png" }).props.onClick());
  assert.equal(input.props.disabled, false);
  await act(async () => renderer.unmount());
});
