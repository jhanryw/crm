import { exigirArea } from "@/lib/areas/guarda";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirArea("meta_ads");
  return children;
}
