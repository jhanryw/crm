import { exigirArea } from "@/lib/areas/guarda";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirArea("google_ads");
  return children;
}
