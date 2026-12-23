const { authentication, addAuthHeader } = require("./authentication");
const newVerifiedDocument = require("./triggers/new_verified_document");
const documentNeedsReview = require("./triggers/document_needs_review");
const extractDocument = require("./creates/extract_document");
const findDocument = require("./searches/find_document");

module.exports = {
  version: "1.0.0",
  platformVersion: "15.0.0",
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
