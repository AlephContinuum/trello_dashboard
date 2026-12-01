import "./globals.css";
import Provider from "@components/provider";
import Nav from "@components/Nav";

export const metadata = {
  title: "Trello Dashboard",
  description: "Boards, lists and cards with drag-and-drop and an AI board summary",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="backdrop" />
        <div className="wash" />
        <Provider>
          <div className="relative z-10 flex min-h-screen flex-col">
            <Nav />
            <main className="flex flex-1 flex-col">{children}</main>
          </div>
        </Provider>
      </body>
    </html>
  );
}
