import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import {
  getStudentByStudentId,
  getElectionById,
  hasStudentVoted,
  castVotes,
  getPositionsByElection,
  getCandidatesByElection,
} from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { student_id, pin, election_id, selections } = body as {
      student_id: string;
      pin: string;
      election_id: number;
      selections: { position_id: number; candidate_id: number }[];
    };

    // 1. Validate student credentials
    const student = await getStudentByStudentId(student_id);
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 401 });
    }
    const validPin = await bcrypt.compare(String(pin), student.pin_hash);
    if (!validPin) {
      return NextResponse.json({ error: "Invalid PIN" }, { status: 401 });
    }

    // 2. Validate election
    const election = await getElectionById(election_id);
    if (!election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }
    if (election.status !== "active") {
      return NextResponse.json({ error: "This election is not currently active" }, { status: 400 });
    }

    // 3. Check if already voted
    const alreadyVoted = await hasStudentVoted(election_id, student.id);
    if (alreadyVoted) {
      return NextResponse.json({ error: "You have already voted in this election" }, { status: 409 });
    }

    // 4. Validate selections — each selection must be a real candidate for a
    //    position in this election, with no duplicates and within max_votes.
    if (!Array.isArray(selections)) {
      return NextResponse.json({ error: "selections must be an array" }, { status: 400 });
    }

    const positions = await getPositionsByElection(election_id);
    const candidates = await getCandidatesByElection(election_id);

    const posIds = new Set<number>(positions.map((p: any) => p.id));
    const candidatePosition = new Map<number, number>(
      candidates.map((c: any) => [c.id, c.position_id])
    );
    const maxVotesByPos = new Map<number, number>(
      positions.map((p: any) => [p.id, p.max_votes])
    );
    const counts = new Map<number, number>();
    const seenCandidates = new Set<number>();

    for (const sel of selections) {
      if (!sel || typeof sel !== "object") {
        return NextResponse.json({ error: "Invalid selection" }, { status: 400 });
      }
      const positionId = Number(sel.position_id);
      const candidateId = Number(sel.candidate_id);

      if (!posIds.has(positionId)) {
        return NextResponse.json({ error: `Invalid position: ${sel.position_id}` }, { status: 400 });
      }
      if (candidatePosition.get(candidateId) !== positionId) {
        return NextResponse.json({ error: `Invalid candidate: ${sel.candidate_id}` }, { status: 400 });
      }
      if (seenCandidates.has(candidateId)) {
        return NextResponse.json({ error: "Duplicate candidate selection" }, { status: 400 });
      }
      seenCandidates.add(candidateId);

      const nextCount = (counts.get(positionId) ?? 0) + 1;
      if (nextCount > (maxVotesByPos.get(positionId) ?? 1)) {
        return NextResponse.json({ error: "Too many selections for a position" }, { status: 400 });
      }
      counts.set(positionId, nextCount);
    }

    for (const p of positions) {
      const hasCandidates = candidates.some((c: any) => c.position_id === p.id);
      if (hasCandidates && !counts.get(p.id)) {
        return NextResponse.json({ error: `Please vote for ${p.title}` }, { status: 400 });
      }
    }

    // 5. Cast votes (atomic — voter record + ballots in one transaction)
    try {
      await castVotes(election_id, student.id, selections);
    } catch (err: any) {
      if (err?.code === "23505") {
        return NextResponse.json({ error: "You have already voted in this election" }, { status: 409 });
      }
      throw err;
    }

    return NextResponse.json({ success: true, message: "Your vote has been recorded." });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
