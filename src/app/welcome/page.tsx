import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { WelcomeView } from "./welcome-view";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");

  return <WelcomeView />;
}
