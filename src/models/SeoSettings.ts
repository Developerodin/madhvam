import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose";

const SectionSchema = new Schema(
  {
    searchConsole: { type: Boolean, default: true },
    topPages: { type: Boolean, default: true },
    pageSeo: { type: Boolean, default: true },
    files: { type: Boolean, default: true },
    outreach: { type: Boolean, default: true },
  },
  { _id: false },
);

const SeoSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    googleRefreshTokenEnc: { type: String, default: "", select: false },
    googleConnected: { type: Boolean, default: false },
    googleConnectedAt: { type: Date, default: null },
    propertyAccess: { type: Boolean, default: false },
    lastFetchAt: { type: Date, default: null },
    lastFinalDate: { type: String, default: "" },
    lastConnectionError: { type: String, default: "" },
    sections: { type: SectionSchema, default: () => ({}) },
    fileCheck: { type: Schema.Types.Mixed, default: null },
    pageCheck: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

export type SeoSettingsDoc = InferSchemaType<typeof SeoSettingsSchema> & {
  _id: Schema.Types.ObjectId;
};

export const SeoSettings: Model<SeoSettingsDoc> =
  models.SeoSettings || model<SeoSettingsDoc>("SeoSettings", SeoSettingsSchema);
