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

import React, { useEffect, useState, Suspense } from "react";
import { connect } from "react-redux";
import T from "i18n-react/dist/i18n-react";
import { Switch, Route, Redirect } from "react-router-dom";
import AjaxLoader from "openstack-uicore-foundation/lib/components/ajaxloader";
import { getAllFromSummit } from "../actions/base-actions";
import ClockComponent from "../components/clock";
import { getAllowedLandingSelectionPlanId } from "../utils/methods";

const AllPlansLayout = React.lazy(() => import("./all-plans-layout"));
const PlanSelectionPage = React.lazy(() => import("../pages/plan-selection-page"));

const SummitLayout = ({
  summit,
  loading,
  match,
  speaker,
  location,
  baseLoaded,
  ...props
}) => {
  const urlSummitSlug = match.params.summit_slug;
  const summitSlug = summit?.slug;
  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // get summit data on every refresh
  useEffect(() => {
    props
      .getAllFromSummit(urlSummitSlug, true)
      .then(() => setDataLoaded(true))
      .catch(() => setLoadError(true));
  }, []);

  if (loadError) {
    return (
      <div className="small-page-wrap">
        {T.translate("errors.load_data_error")}
      </div>
    );
  }

  if (summitSlug !== urlSummitSlug || !baseLoaded || !dataLoaded) return null;

  // check if speaker profile exists, if not redirect
  if (
    (!speaker || !speaker.id) &&
    !location.pathname.includes("/profile") &&
    !loading
  ) {
    // only keep the landing plan in the URL if the user can actually submit to it, otherwise
    // SelectionPlanLayout's guard bounces us back here and we redirect again, forever
    const spLanding = getAllowedLandingSelectionPlanId(summit);

    return (
      <Redirect
        exact
        to={{
          pathname: `/app/${summit.slug}/${spLanding ? `all-plans/${spLanding}/profile` : "all-plans/profile"
            }`
        }}
      />
    );
  }

  return (
    <>
      <ClockComponent active summit={summit} />
      <Suspense fallback={<AjaxLoader show relative size={120} />}>
        <Switch>
          <Route
            strict
            exact
            path={`${match.url}/select-plan`}
            component={PlanSelectionPage}
          />
          <Route path={`${match.url}/all-plans`} component={AllPlansLayout} />
          <Route
            path={`${match.url}/:selection_plan_id(\\d+)/presentations`}
            render={(props) => (
              <Redirect
                to={`/app/${summitSlug}/all-plans/${props.match.params.selection_plan_id}`}
              />
            )}
          />
          <Route
            path={`${match.url}/profile`}
            render={() => (
              <Redirect to={`/app/${summitSlug}/all-plans/profile`} />
            )}
          />
          <Route
            render={() => <Redirect to={`/app/${summitSlug}/all-plans`} />}
          />
        </Switch>
      </Suspense>
    </>
  );
};

const mapStateToProps = ({ baseState }) => ({
  speaker: baseState.speaker,
  summit: baseState.summit,
  loading: baseState.loading,
  baseLoaded: baseState.baseLoaded
});

export default connect(mapStateToProps, {
  getAllFromSummit
})(SummitLayout);
