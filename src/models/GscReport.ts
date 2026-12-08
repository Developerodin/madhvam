import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose";
import { GSC_CACHE_TTL_SECONDS } from "@/lib/seo/types";

const GscReportSchema = new Schema(
  {
    cacheKey: { type: String, required: true, unique: true },
    property: { type: String, required: true, index: true },
    searchType: { type: String, required: true },
    fetchedAt: { type: Date, required: true },
    report: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

GscReportSchema.index(
  { fetchedAt: 1 },
  { expireAfterSeconds: GSC_CACHE_TTL_SECONDS },
);

export type GscReportDoc = InferSchemaType<typeof GscReportSchema> & {
  _id: Schema.Types.ObjectId;
};

export const GscReport: Model<GscReportDoc> =
  models.GscReport || model<GscReportDoc>("GscReport", GscReportSchema);
