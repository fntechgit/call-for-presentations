/**
 * Copyright 2018 OpenStack Foundation
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 * http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 * */

import {
  getAppTexts,
  getAllowedLandingSelectionPlanId,
  getCurrentSelectionPlanId,
  getSubmissionsPath
} from "./methods";
import { SP_LANDING } from "./constants";

const originalLocalStorage = global.localStorage;

afterEach(() => {
  global.localStorage = originalLocalStorage;
});

const setLanding = (value) => {
  global.localStorage = {
    getItem: (key) =>
      key === SP_LANDING && value !== null ? String(value) : null
  };
};

const summitWithPlans = (...ids) => ({
  selection_plans: ids.map((id) => ({ id }))
});

describe("getAllowedLandingSelectionPlanId", () => {
  it("returns the landing plan id when the user is allowed to submit to it", () => {
    setLanding(123);

    expect(getAllowedLandingSelectionPlanId(summitWithPlans(45, 123))).toBe(
      123
    );
  });

  it("returns null when the landing plan is not among the allowed plans", () => {
    // stale SP_LANDING: id kept from another summit or a closed plan.
    // this is the precondition of the /all-plans/{id}/profile redirect loop
    setLanding(999);

    expect(
      getAllowedLandingSelectionPlanId(summitWithPlans(45, 123))
    ).toBeNull();
  });

  it("returns null when no landing plan was ever stored", () => {
    setLanding(null);

    expect(
      getAllowedLandingSelectionPlanId(summitWithPlans(45, 123))
    ).toBeNull();
  });

  it("returns null when the stored value is not a usable plan id", () => {
    setLanding("");
    expect(
      getAllowedLandingSelectionPlanId(summitWithPlans(45, 123))
    ).toBeNull();

    setLanding("not-a-plan");
    expect(
      getAllowedLandingSelectionPlanId(summitWithPlans(45, 123))
    ).toBeNull();
  });

  it("returns null for a non-positive id even if a plan matches it", () => {
    setLanding(0);

    expect(
      getAllowedLandingSelectionPlanId(summitWithPlans(0, 123))
    ).toBeNull();
  });

  it("returns null when the allowed plans are not loaded yet", () => {
    setLanding(123);

    expect(getAllowedLandingSelectionPlanId(undefined)).toBeNull();
    expect(getAllowedLandingSelectionPlanId({})).toBeNull();
  });
});

describe("getSubmissionsPath", () => {
  it("keeps the landing plan in the path when the user can submit to it", () => {
    setLanding(123);

    expect(getSubmissionsPath(summitWithPlans(45, 123))).toBe("all-plans/123");
  });

  it("falls back to the global submissions path when the landing plan is stale", () => {
    setLanding(999);

    expect(getSubmissionsPath(summitWithPlans(45, 123))).toBe("all-plans");
  });

  it("falls back to the global submissions path when no landing plan was stored", () => {
    setLanding(null);

    expect(getSubmissionsPath(summitWithPlans(45, 123))).toBe("all-plans");
  });

  it("prefers the current route plan over a stale SP_LANDING", () => {
    setLanding(81);

    expect(getSubmissionsPath(summitWithPlans(79, 81), 79)).toBe(
      "all-plans/79"
    );
  });

  it("ignores an explicit plan that is not among the allowed plans and falls back to the landing plan", () => {
    setLanding(81);

    expect(getSubmissionsPath(summitWithPlans(79, 81), 999)).toBe(
      "all-plans/81"
    );
  });
});

describe("getCurrentSelectionPlanId", () => {
  const originalWindow = global.window;
  const visit = (path) => {
    global.window = { location: { href: `https://cfp.example${path}` } };
  };

  afterEach(() => {
    global.window = originalWindow;
  });

  it("prefers the route param", () => {
    visit("/app/summit/all-plans/5");

    expect(
      getCurrentSelectionPlanId({ params: { selection_plan_id: "9" } })
    ).toBe(9);
  });

  it.each([
    ["/app/summit/all-plans/5", 5],
    ["/app/my-summit/all-plans/5", 5],
    ["/app/my-summit-2026/all-plans/5/presentations/10/summary", 5]
  ])("reads the plan from %s", (path, expected) => {
    visit(path);

    expect(getCurrentSelectionPlanId()).toBe(expected);
  });

  it.each([
    "/app/my-summit/all-plans",
    "/app/my-summit/all-plans/profile",
    "/app/my-summit"
  ])("returns 0 outside a plan (%s)", (path) => {
    visit(path);

    expect(getCurrentSelectionPlanId()).toBe(0);
  });
});

describe("getAppTexts", () => {
  it("applies the tenant overrides on top of the language texts", () => {
    const texts = getAppTexts("en", "openstack");

    expect(texts.presentations.submission_plan).toBe("CFP Submission Period");
    expect(texts.landing.call_for_presentations).toBe("Call for Presentations");
  });

  it("loads the language when the tenant has no override file for it", () => {
    const texts = getAppTexts("zh", "openstack");

    expect(texts.landing.call_for_presentations).toBe("征集演讲");
  });

  it("shows english for keys missing from the language texts", () => {
    const zh = require("../i18n/zh.json");
    expect(zh.presentations.no_presentations).toBeUndefined();

    const texts = getAppTexts("zh", "unknown-tenant");

    expect(texts.presentations.no_presentations).toBe(
      "No {presentations} submitted."
    );
    expect(texts.landing.call_for_presentations).toBe("征集演讲");
  });

  it("loads the language when the tenant has no override folder", () => {
    const texts = getAppTexts("en", "unknown-tenant");

    expect(texts.presentations.submission_plan).toBe("Submission Plan");
  });

  it("falls back to english for an unsupported language", () => {
    const texts = getAppTexts("xx", "unknown-tenant");

    expect(texts.landing.call_for_presentations).toBe("Call for Presentations");
    expect(texts.presentations.submission_plan).toBe("Submission Plan");
  });

  it("keeps the tenant english overrides when falling back to english", () => {
    const texts = getAppTexts("es", "openstack");

    expect(texts.landing.call_for_presentations).toBe("Call for Presentations");
    expect(texts.presentations.submission_plan).toBe("CFP Submission Period");
  });

  it("does not modify the base language texts", () => {
    getAppTexts("en", "openstack");

    expect(require("../i18n/en.json").presentations.submission_plan).toBe(
      "Submission Plan"
    );
  });
});
