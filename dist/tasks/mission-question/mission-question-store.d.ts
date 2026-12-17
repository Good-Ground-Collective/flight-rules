import { z } from 'zod';
import { FlightRulesHome } from '../../shared/flight-rules-home/flight-rules-home.js';
import { type MissionQuestion, type MissionQuestionKey } from './mission-question.schema.js';
declare const MissionQuestionStorePropsSchema: z.ZodObject<{
    flightRulesHome: z.ZodDefault<z.ZodInstanceOf<FlightRulesHome>>;
}, z.core.$strip>;
export type MissionQuestionStoreProps = z.input<typeof MissionQuestionStorePropsSchema>;
/**
 * Keeps the questions a mission has asked a person and not yet closed, one JSON
 * file per mission under `<flight-rules home>/missions/questions/`, keyed by the
 * tracker identity, the scope and the id like the mission's run. It is separate
 * from the run: a question can be asked before the run exists, and starting or
 * stopping a mission leaves it alone, so the next run on the same scope finds
 * the open question instead of asking it again.
 *
 * A missing file is an empty list. A file that cannot be read or does not hold
 * this mission's questions is a `MissionQuestionError` naming it, never an empty
 * list, because an empty list would make the agent ask the question twice.
 */
export declare class MissionQuestionStore {
    private readonly flightRulesHome;
    private readonly stateFile;
    constructor(props?: MissionQuestionStoreProps);
    folder(): string;
    /** The open questions, oldest first. */
    list(key: MissionQuestionKey): MissionQuestion[];
    /** Records a question. Adding a `questionId` that is already recorded replaces that entry, so the list never holds an id twice. */
    add(key: MissionQuestionKey, question: MissionQuestion): MissionQuestion[];
    /** Removes a question that was answered or dropped; an id that is not recorded is an error. */
    close(key: MissionQuestionKey, questionId: string): MissionQuestion;
    private read;
    private write;
    private pathFor;
}
export {};
