import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose";
import { OUTREACH_PLATFORMS } from "@/lib/seo/types";

const OutreachEntrySchema = new Schema(
  {
    platform: {
      type: String,
      required: true,
      enum: OUTREACH_PLATFORMS,
    },
    date: { type: String, required: true },
    pagePath: { type: String, default: "" },
    shortTitle: { type: String, default: "" },
    ourPage: { type: String, default: "" },
    postedUrl: { type: String, required: true },
    notes: { type: String, default: "" },
  },
  { timestamps: true },
);

OutreachEntrySchema.index({ date: -1, createdAt: -1 });

export type OutreachEntryDoc = InferSchemaType<typeof OutreachEntrySchema> & {
  _id: Schema.Types.ObjectId;
};

export const OutreachEntry: Model<OutreachEntryDoc> =
  models.OutreachEntry ||
  model<OutreachEntryDoc>("OutreachEntry", OutreachEntrySchema);
