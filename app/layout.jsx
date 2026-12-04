import "./globals.css";
import Provider from "@components/provider";
import Shell from "@components/Shell";
import Chat from "@components/Chat";

export const metadata = {
  title: "Trello Dashboard",
  description: "Boards, lists and cards with drag-and-drop, sharing and AI summaries",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <Provider>
          <Shell>{children}</Shell>
          {/* z-40: card, share and command dialogs (z-50 and up) cover the chat */}
          <Chat />
        </Provider>
      </body>
    </html>
  );
}
