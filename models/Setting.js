const mongoose = require("mongoose");

const ContributeSchema = new mongoose.Schema(
  {
    doc_id: {
      type: Number,
      required: true,
    },
    language: {
      type: String,
      default: "english",
    },
    speechType: {
      type: String,
      default: "fable",
    },
    contractAddress: {
      type: String,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("assistantSettings", ContributeSchema);
