const { authentication, addAuthHeader } = require("./authentication");
const newVerifiedDocument = require("./triggers/new_verified_document");
const documentNeedsReview = require("./triggers/document_needs_review");
const extractDocument = require("./creates/extract_document");
const findDocument = require("./searches/find_document");
const { version, dependencies } = require("./package.json");

module.exports = {
  version,
  platformVersion: dependencies["zapier-platform-core"],
  flags: { cleanInputData: true },
  authentication,
  beforeRequest: [addAuthHeader],
  triggers: {
    [newVerifiedDocument.key]: newVerifiedDocument,
    [documentNeedsReview.key]: documentNeedsReview,
  },
  creates: {
    [extractDocument.key]: extractDocument,
  },
  searches: {
    [findDocument.key]: findDocument,
  },
};
