import { version } from "../../package.json";

const local = process.env.APP_ENV === "local" || process.env.NODE_ENV === "development";

export const projectVersion =
  process.env.NEXT_PUBLIC_BOBUSANG_VERSION || (local ? `${version.split("-")[0]}-local` : version);
