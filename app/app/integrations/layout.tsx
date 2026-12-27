import { exigirArea } from "@/lib/areas/guarda";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirArea("integracoes");
  return children;
}
