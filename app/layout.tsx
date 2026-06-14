import { Providers } from "./providers";
import "./globals.css";

export const metadata = {
  title: "Anymind",
  description: "Collaborative Agent Workflow Platform"
};


export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  );
}
