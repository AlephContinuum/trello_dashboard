"use client";
import { useParams } from "next/navigation";
import Board from "@components/Board";

export default function BoardPage() {
  const { id } = useParams();
  return <Board id={id} />;
}
