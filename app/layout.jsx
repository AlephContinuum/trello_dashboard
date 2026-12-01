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
      <body className="min-h-screen flex flex-col">
        <Provider>
          <Nav />
          <main className="flex-1 flex flex-col">{children}</main>
        </Provider>
      </body>
    </html>
  );
}
