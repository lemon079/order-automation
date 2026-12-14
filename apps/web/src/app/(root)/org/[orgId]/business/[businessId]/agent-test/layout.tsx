import { notFound } from "next/navigation";

export default function AgentTestLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  ) {
    notFound();
  }

  return children;
}
