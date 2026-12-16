import { login } from "@/lib/server/auth";
import { failure } from "@/lib/server/http";
export function POST(request: Request) {
  return login(request).catch(failure);
}
