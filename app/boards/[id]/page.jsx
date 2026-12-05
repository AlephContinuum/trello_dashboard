"use client";
import { useParams } from "next/navigation";
import Board from "@components/Board";
import { ParticleField } from "@components/effects";

export default function BoardPage() {
  const { id } = useParams();
  return (
    <>
      {/* The particle floor sits fixed behind the board: a sibling of the lists, never their ancestor (drag-and-drop) */}
      <ParticleField />
      <Board id={id} />
    </>
  );
}
