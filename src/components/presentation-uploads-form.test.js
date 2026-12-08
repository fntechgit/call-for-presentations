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

import * as Sentry from "@sentry/react";
import Swal from "sweetalert2";
import { initLogOut } from "openstack-uicore-foundation/lib/security/methods";
import history from "../history";
import PresentationUploadsForm from "./presentation-uploads-form";

jest.mock("@sentry/react", () => ({ captureMessage: jest.fn() }));
jest.mock(
  "awesome-bootstrap-checkbox/awesome-bootstrap-checkbox.css",
  () => ({})
);
jest.mock(
  "openstack-uicore-foundation/lib/components/raw-html",
  () => () => null
);
jest.mock(
  "openstack-uicore-foundation/lib/components/inputs/upload-input-v2",
  () =>
    function UploadInputV2() {
      return null;
    }
);
jest.mock(
  "openstack-uicore-foundation/lib/components/inputs/upload-input-v4",
  () =>
    function UploadInputV4() {
      return null;
    }
);
jest.mock(
  "openstack-uicore-foundation/lib/css/components/inputs/upload-input-v4.css",
  () => ({})
);
jest.mock("openstack-uicore-foundation/lib/utils/methods", () => ({
  findElementPos: () => 0
}));
jest.mock("openstack-uicore-foundation/lib/security/methods", () => ({
  initLogOut: jest.fn()
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));
jest.mock("i18n-react/dist/i18n-react", () => ({ translate: (key) => key }));
jest.mock("./presentation-submit-buttons", () => () => null);
jest.mock("../utils/methods", () => ({ scrollToError: jest.fn() }));
jest.mock("../history", () => ({ block: jest.fn() }));

const mediaType = {
  id: 5,
  name: "Slides",
  max_size: 10240, // KB, as summit-api serializes it
  max_uploads_qty: 2,
  is_editable: true,
  is_mandatory: false,
  type: { allowed_extensions: ["PDF"] }
};

const makeForm = (props = {}) =>
  new PresentationUploadsForm({
    entity: { id: 10, media_uploads: [] },
    errors: {},
    ...props
  });

const findByType = (node, name) => {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findByType(child, name);
      if (found) return found;
    }
    return null;
  }
  if (node.type?.name === name) return node;
  return findByType(node.props?.children, name);
};

const renderUploadInput = (name) => {
  const form = makeForm({
    summit: {},
    presentation: { getAllowedMediaUploads: () => [mediaType] },
    step: "UPLOADS"
  });
  return findByType(form.render(), name);
};

const talk = { name: "talk.mp4", size: 120 };
const slides = { name: "slides.pdf", size: 40 };
const completed = (file) => ({
  path: "upload/abc/",
  name: `abc_${file.name}`
});
const data = { media_type: mediaType, media_upload: [] };
const flush = () => new Promise(setImmediate);

// the form is never mounted, so state updates are applied by hand
const withState = (form) => {
  form.setState = (update) => {
    form.state = { ...form.state, ...update(form.state) };
  };
  return form;
};

describe("PresentationUploadsForm.onUploadError", () => {
  beforeEach(() => jest.clearAllMocks());

  it("reports a dropped-connection upload failure to Sentry", () => {
    makeForm().onUploadError(
      "Server responded with 0 code.",
      undefined,
      "media_upload_5"
    );

    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Media upload failed: Server responded with 0 code.",
      expect.objectContaining({
        level: "error",
        tags: { upload_status: "none" },
        extra: expect.objectContaining({
          presentation_id: 10,
          upload_input: "media_upload_5"
        })
      })
    );
  });

  it("reports a server error response with its status and message", () => {
    makeForm().onUploadError(
      { message: "server error" },
      500,
      "media_upload_5"
    );

    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "Media upload failed: server error",
      expect.objectContaining({ tags: { upload_status: 500 } })
    );
  });

  it("reports the same failure once when the upload input repeats it per chunk", () => {
    const form = makeForm();
    for (let i = 0; i < 6; i++)
      form.onUploadError(
        "Server responded with 0 code.",
        undefined,
        "media_upload_5"
      );

    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
  });

  it("shows the server message from a V4 403 error and logs out", () => {
    const error = Object.assign(new Error("forbidden"), { status: 403 });
    makeForm().onUploadError(error, error.status, "media_upload_5");

    expect(Swal.fire).toHaveBeenCalledWith("ERROR", "forbidden", "error");
    expect(initLogOut).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("keeps logging out on 403 without reporting to Sentry", () => {
    makeForm().onUploadError({ detail: "forbidden" }, 403, "media_upload_5");

    expect(initLogOut).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });
});

describe("PresentationUploadsForm upload input selection", () => {
  // jest runs in the node environment, so the env globals app.js sets live on a stub window
  beforeEach(() => {
    global.window = { FILE_UPLOAD_API_BASE_URL: "https://files.test" };
  });
  afterAll(() => {
    delete global.window;
  });

  it("renders UploadInputV4 against the file API base when the flag is 'true'", () => {
    window.FILE_UPLOAD_USE_V4 = "true";

    const input = renderUploadInput("UploadInputV4");

    expect(input).not.toBeNull();
    expect(renderUploadInput("UploadInputV2")).toBeNull();
    expect(input.props.postUrl).toBe("https://files.test/api/v1/files");
    expect(input.props).not.toHaveProperty("djsConfig");
    expect(input.props).not.toHaveProperty("parallelChunkUploads");
  });

  it("passes V4 the max size in MB, converted from the KB summit-api sends", () => {
    window.FILE_UPLOAD_USE_V4 = "true";

    const input = renderUploadInput("UploadInputV4");

    expect(input.props.getMaxSize()).toBe(10);
    expect(input.props.mediaType.id).toBe(5);
  });

  it.each([undefined, "false", "1"])(
    "keeps UploadInputV2 on the chunked endpoint when the flag is %p",
    (flag) => {
      window.FILE_UPLOAD_USE_V4 = flag;

      const input = renderUploadInput("UploadInputV2");

      expect(input).not.toBeNull();
      expect(renderUploadInput("UploadInputV4")).toBeNull();
      expect(input.props.postUrl).toBe(
        "https://files.test/api/v1/files/upload"
      );
      expect(input.props.djsConfig).toEqual(
        expect.objectContaining({ withCredentials: true })
      );
      expect(input.props.parallelChunkUploads).toBe(true);
    }
  );
});

describe("PresentationUploadsForm.onUploadComplete", () => {
  it("saves the media upload with filepath built from path + name", () => {
    const onSaveMU = jest.fn(() => Promise.resolve());
    const form = makeForm({ onSaveMU });

    form.onUploadComplete(
      { path: "upload/abc/", name: "slides.pdf" },
      "media_upload_5",
      { media_type: mediaType, media_upload: [] }
    );

    expect(onSaveMU).toHaveBeenCalledWith(expect.objectContaining({ id: 10 }), {
      id: 0,
      media_upload_type_id: 5,
      filepath: "upload/abc/slides.pdf",
      filename: "slides.pdf",
      should_upload: true
    });
  });
});

describe("PresentationUploadsForm leaving the step with uploads running", () => {
  let prompt;
  const mountForm = () => {
    const form = withState(
      makeForm({
        onSaveMU: jest.fn(() => Promise.resolve()),
        onDeleteMU: jest.fn()
      })
    );
    form.componentDidMount();
    prompt = history.block.mock.calls[0][0];
    return form;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    global.window = {
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    };
  });
  afterAll(() => {
    delete global.window;
  });

  it("asks only while an upload is running", () => {
    const form = mountForm();
    expect(prompt()).toBeUndefined();

    form.onUploadStart("media_upload_5", talk);
    expect(prompt()).toBe("edit_presentation.errors.uploads_in_progress");

    form.onUploadComplete(completed(talk), "media_upload_5", data, talk);
    expect(prompt()).toBeUndefined();
  });

  it("keeps asking while another file of the same input is still uploading", () => {
    const form = mountForm();
    form.onUploadStart("media_upload_5", talk);
    form.onUploadStart("media_upload_5", slides);

    form.onUploadComplete(completed(slides), "media_upload_5", data, slides);
    expect(prompt()).toBe("edit_presentation.errors.uploads_in_progress");

    form.handleRemoveFile(talk);
    expect(prompt()).toBeUndefined();
  });

  it("keeps asking for a retried file after another file of the same input finishes", () => {
    const form = mountForm();
    form.onUploadStart("media_upload_5", talk);
    form.onUploadStart("media_upload_5", slides);

    // slides fails while talk is still uploading, then the user retries it
    form.onUploadError(
      "Server responded with 0 code.",
      undefined,
      "media_upload_5",
      slides
    );
    form.onUploadStart("media_upload_5", slides);

    form.onUploadComplete(completed(talk), "media_upload_5", data, talk);
    expect(prompt()).toBe("edit_presentation.errors.uploads_in_progress");

    form.onUploadComplete(completed(slides), "media_upload_5", data, slides);
    expect(prompt()).toBeUndefined();
  });

  it("asks the browser to confirm a tab close or reload only while an upload is running", () => {
    const form = mountForm();
    const unload = { preventDefault: jest.fn() };
    form.onBeforeUnload(unload);
    expect(unload.preventDefault).not.toHaveBeenCalled();

    form.onUploadStart("media_upload_5", talk);
    form.onBeforeUnload(unload);
    expect(unload.preventDefault).toHaveBeenCalled();
  });

  it("asks the browser to confirm a tab close while a delivered file's save is pending", async () => {
    let resolveSave;
    const form = withState(
      makeForm({
        onSaveMU: jest.fn(
          () =>
            new Promise((resolve) => {
              resolveSave = resolve;
            })
        )
      })
    );
    form.onUploadStart("media_upload_5", talk);
    form.onUploadComplete(completed(talk), "media_upload_5", data, talk);

    const pending = { preventDefault: jest.fn() };
    form.onBeforeUnload(pending);
    expect(pending.preventDefault).toHaveBeenCalled();

    resolveSave();
    await flush();
    const saved = { preventDefault: jest.fn() };
    form.onBeforeUnload(saved);
    expect(saved.preventDefault).not.toHaveBeenCalled();
  });

  it("keeps asking for the running file after another one fails and its row is dismissed", () => {
    const form = mountForm();
    form.onUploadStart("media_upload_5", talk);
    form.onUploadStart("media_upload_5", slides);

    // V4 reports the failed File, then dismissing its error row reports it through onRemove
    form.onUploadError(
      "Server responded with 0 code.",
      undefined,
      "media_upload_5",
      slides
    );
    form.handleRemoveFile(slides);
    expect(prompt()).toBe("edit_presentation.errors.uploads_in_progress");

    form.onUploadComplete(completed(talk), "media_upload_5", data, talk);
    expect(prompt()).toBeUndefined();
  });

  it("matches the delivered upload by its File when two have the same name and size", () => {
    const form = mountForm();
    const first = { name: "talk.mp4", size: 120 };
    const second = { name: "talk.mp4", size: 120 };
    form.onUploadStart("media_upload_5", first);
    form.onUploadStart("media_upload_5", second);

    form.onUploadComplete(completed(second), "media_upload_5", data, second);
    form.onUploadError(
      "Server responded with 0 code.",
      undefined,
      "media_upload_5",
      first
    );
    expect(prompt()).toBeUndefined();
  });

  it("stops asking when the upload fails", () => {
    const form = mountForm();
    form.onUploadStart("media_upload_5", talk);

    form.onUploadError(
      "Server responded with 0 code.",
      undefined,
      "media_upload_5",
      talk
    );
    expect(prompt()).toBeUndefined();
  });
});

describe("PresentationUploadsForm after a file is saved", () => {
  beforeEach(() => {
    global.window = {
      FILE_UPLOAD_API_BASE_URL: "https://files.test",
      FILE_UPLOAD_USE_V4: "true"
    };
  });
  afterAll(() => {
    delete global.window;
  });

  const inputKey = (form) => findByType(form.render(), "UploadInputV4").key;

  it("remounts the input only once none of its uploads are running", async () => {
    const form = withState(
      makeForm({
        summit: {},
        presentation: { getAllowedMediaUploads: () => [mediaType] },
        onSaveMU: jest.fn(() => Promise.resolve())
      })
    );
    const initialKey = inputKey(form);
    form.onUploadStart("media_upload_5", talk);
    form.onUploadStart("media_upload_5", slides);

    form.onUploadComplete(completed(slides), "media_upload_5", data, slides);
    await flush();
    expect(inputKey(form)).toBe(initialKey);

    form.onUploadComplete(completed(talk), "media_upload_5", data, talk);
    await flush();
    expect(inputKey(form)).not.toBe(initialKey);
  });

  describe("with UploadInputV2 (flag off)", () => {
    // Dropzone calls the djsConfig init with itself, the same way the wrapper does
    const setupV2 = () => {
      window.FILE_UPLOAD_USE_V4 = undefined;
      const form = withState(
        makeForm({
          summit: {},
          presentation: { getAllowedMediaUploads: () => [mediaType] },
          onSaveMU: jest.fn(() => Promise.resolve())
        })
      );
      const v2 = () => findByType(form.render(), "UploadInputV2");
      const dropzone = { files: [] };
      v2().props.djsConfig.init.call(dropzone);
      return { form, dropzone, v2Key: () => v2().key };
    };

    // V2's Dropzone counts its own uploaded files plus value, so without a remount
    // the second file of a max-2 type is rejected with "Max files reached."
    it("remounts after each save when its files were picked one at a time", async () => {
      const { form, dropzone, v2Key } = setupV2();
      const firstKey = v2Key();

      dropzone.files = [{ status: "success" }];
      form.onUploadComplete(completed(talk), "media_upload_5", data);
      await flush();
      const secondKey = v2Key();
      expect(secondKey).not.toBe(firstKey);

      dropzone.files = [{ status: "success" }];
      form.onUploadComplete(completed(slides), "media_upload_5", data);
      await flush();
      expect(v2Key()).not.toBe(secondKey);
    });

    // a remount unmounts Dropzone, which aborts the transfers still running
    it("waits for another file still uploading, then remounts once it is saved", async () => {
      const { form, dropzone, v2Key } = setupV2();
      const initialKey = v2Key();
      const second = { status: "uploading" };
      dropzone.files = [{ status: "success" }, second];

      form.onUploadComplete(completed(talk), "media_upload_5", data);
      await flush();
      expect(v2Key()).toBe(initialKey);

      second.status = "success";
      form.onUploadComplete(completed(slides), "media_upload_5", data);
      await flush();
      expect(v2Key()).not.toBe(initialKey);
    });

    it("runs the waiting remount when the other file fails", async () => {
      const { form, dropzone, v2Key } = setupV2();
      const initialKey = v2Key();
      const second = { status: "uploading" };
      dropzone.files = [{ status: "success" }, second];

      form.onUploadComplete(completed(talk), "media_upload_5", data);
      await flush();
      expect(v2Key()).toBe(initialKey);

      second.status = "error";
      form.onUploadError(
        "Server responded with 0 code.",
        undefined,
        "media_upload_5"
      );
      expect(v2Key()).not.toBe(initialKey);
    });
  });

  describe("with a failed file in the same input", () => {
    const video = { name: "demo.mov", size: 300 };
    const setup = () =>
      withState(
        makeForm({
          summit: {},
          presentation: { getAllowedMediaUploads: () => [mediaType] },
          onSaveMU: jest.fn(() => Promise.resolve())
        })
      );
    const fail = (form, file) =>
      form.onUploadError(
        "Server responded with 0 code.",
        undefined,
        "media_upload_5",
        file
      );

    it("keeps the failed row until it is dismissed when a retried sibling is saved", async () => {
      const form = setup();
      const initialKey = inputKey(form);
      form.onUploadStart("media_upload_5", talk);
      form.onUploadStart("media_upload_5", slides);

      // both fail on a dropped connection, the user retries only slides
      fail(form, talk);
      fail(form, slides);
      form.onUploadStart("media_upload_5", slides);
      form.onUploadComplete(completed(slides), "media_upload_5", data, slides);
      await flush();
      expect(inputKey(form)).toBe(initialKey);

      form.handleRemoveFile(talk);
      expect(inputKey(form)).not.toBe(initialKey);
    });

    it("keeps the failed row when a sibling upload is cancelled", async () => {
      const form = setup();
      const initialKey = inputKey(form);
      form.onUploadStart("media_upload_5", talk);
      form.onUploadStart("media_upload_5", slides);
      form.onUploadStart("media_upload_5", video);

      fail(form, video);
      form.onUploadComplete(completed(talk), "media_upload_5", data, talk);
      await flush();
      form.handleRemoveFile(slides);
      expect(inputKey(form)).toBe(initialKey);

      form.handleRemoveFile(video);
      expect(inputKey(form)).not.toBe(initialKey);
    });

    it("does not ask before leaving for a file that only failed", () => {
      const form = setup();
      form.onUploadStart("media_upload_5", talk);
      fail(form, talk);

      const unload = { preventDefault: jest.fn() };
      form.onBeforeUnload(unload);
      expect(unload.preventDefault).not.toHaveBeenCalled();
    });
  });
});

describe("PresentationUploadsForm removing a saved file", () => {
  it("sends one DELETE until the first one returns", async () => {
    let resolveDelete;
    const onDeleteMU = jest.fn(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        })
    );
    const form = makeForm({ onDeleteMU });
    const saved = { id: 77, filename: "talk.mp4" };

    form.handleRemoveFile(saved);
    form.handleRemoveFile(saved);
    expect(onDeleteMU).toHaveBeenCalledTimes(1);

    resolveDelete();
    await flush();
    form.handleRemoveFile(saved);
    expect(onDeleteMU).toHaveBeenCalledTimes(2);
  });
});

describe("PresentationUploadsForm submitting the step", () => {
  const mandatory = { ...mediaType, is_mandatory: true, min_uploads_qty: 1 };

  it("counts a delivered file whose save has not returned toward the minimum", async () => {
    let resolveSave;
    const onSubmit = jest.fn();
    const form = makeForm({
      entity: { id: 10, type_id: 3, media_uploads: [] },
      summit: {
        event_types: [{ id: 3, allowed_media_upload_types: [mandatory] }]
      },
      onSaveMU: jest.fn(
        () =>
          new Promise((resolve) => {
            resolveSave = resolve;
          })
      ),
      onSubmit
    });

    form.onUploadComplete(completed(slides), "media_upload_5", {
      media_type: mandatory,
      media_upload: []
    });
    form.handleSubmit({ preventDefault: () => {} });

    expect(onSubmit).toHaveBeenCalled();
    expect(form.state.errors).toEqual({});
    resolveSave();
    await flush();
  });
});
