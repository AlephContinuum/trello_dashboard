"use client";
import { SessionProvider } from "next-auth/react";
import { MotionConfig } from "motion/react";

import { ConfettiProvider, ToastProvider } from "@components/ui";

// reducedMotion="user": springs and slides turn into simple fades for people who ask for less motion
const Provider = ({ children, session }) => (
  <SessionProvider session={session}>
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <ConfettiProvider>{children}</ConfettiProvider>
      </ToastProvider>
    </MotionConfig>
  </SessionProvider>
);

export default Provider;
