/**
 * @jest-environment jsdom
 */
/**
 * Copyright 2026 OpenStack Foundation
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

import React from "react";
import { createStore, applyMiddleware } from "redux";
import thunk from "redux-thunk";
import { Provider } from "react-redux";
import { render, screen } from "@testing-library/react";
import LandingPage from "./landing-page";

jest.mock("i18n-react/dist/i18n-react", () => ({ translate: (key) => key }));
jest.mock("../styles/landing-page.less", () => ({}));
jest.mock("./selection-process-page", () => () => null);
jest.mock("./tracks-guide-page", () => () => null);
// render only the FNtech landing, as configured by EXCLUSIVE_SECTIONS on speakermgmt
jest.mock("openstack-uicore-foundation/lib/components", () => ({
  Exclusive: ({ name, children }) =>
    name === "fntech-landing" ? children : null
}));
jest.mock("../actions/base-actions", () => ({
  getAllFromSummit: jest.fn(() => () => Promise.resolve()),
  getSelectionPlanSettings: jest.fn(() => () => Promise.resolve())
}));

const IDP_BASE_URL = "https://idp.example.com";
const OAUTH2_CLIENT_ID = "cfp.openstack.client";

const renderLanding = (backUrl) => {
  const store = createStore(
    () => ({
      loggedUserState: { isLoggedUser: false, member: null },
      baseState: {
        speaker: null,
        loading: false,
        summit: { name: "OCP EMEA 2027" },
        selectionPlansSettings: {}
      }
    }),
    applyMiddleware(thunk)
  );
  return render(
    <Provider store={store}>
      <LandingPage
        summitSlug="2027ocpemea"
        match={{ params: {} }}
        backUrl={backUrl}
      />
    </Provider>
  );
};

const getRegisterUrl = async () => {
  const label = await screen.findByText("landing.sign_up");
  return new URL(label.closest("a").getAttribute("href"));
};

describe("LandingPage 'Create an FNid' link", () => {
  beforeEach(() => {
    window.IDP_BASE_URL = IDP_BASE_URL;
    window.OAUTH2_CLIENT_ID = OAUTH2_CLIENT_ID;
  });

  it("sends the registration back through /auth/login with the deep link as BackUrl", async () => {
    renderLanding("/app/2027ocpemea/all-plans/91");

    const registerUrl = await getRegisterUrl();
    expect(`${registerUrl.origin}${registerUrl.pathname}`).toBe(
      `${IDP_BASE_URL}/auth/register`
    );
    expect(registerUrl.searchParams.get("client_id")).toBe(OAUTH2_CLIENT_ID);

    // the IDP only accepts redirect URIs registered on the client (exact match, query ignored)
    const redirectUri = new URL(registerUrl.searchParams.get("redirect_uri"));
    expect(`${redirectUri.origin}${redirectUri.pathname}`).toBe(
      `${window.location.origin}/auth/login`
    );
    expect(redirectUri.searchParams.get("BackUrl")).toBe(
      "/app/2027ocpemea/all-plans/91"
    );
  });

  it("falls back to the summit landing when there is no back url", async () => {
    renderLanding(undefined);

    const registerUrl = await getRegisterUrl();
    const redirectUri = new URL(registerUrl.searchParams.get("redirect_uri"));
    expect(redirectUri.searchParams.get("BackUrl")).toBe("/app/2027ocpemea");
  });

  it("keeps a back url with its own query string intact", async () => {
    const backUrl = "/app/2027ocpemea/all-plans/91?tab=speakers&step=2";
    renderLanding(backUrl);

    const registerUrl = await getRegisterUrl();
    expect(registerUrl.searchParams.get("client_id")).toBe(OAUTH2_CLIENT_ID);
    const redirectUri = new URL(registerUrl.searchParams.get("redirect_uri"));
    expect(redirectUri.searchParams.get("BackUrl")).toBe(backUrl);
  });
});
