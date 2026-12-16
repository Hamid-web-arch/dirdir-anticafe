-- Səsvermə ayarları: çox seçim, ən çox neçə cavab, səsi dəyişmək
ALTER TABLE "Poll" ADD COLUMN "maxChoices" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Poll" ADD COLUMN "allowChange" BOOLEAN NOT NULL DEFAULT false;

-- Bir nəfər bir neçə variant seçə bilər: unikallıq variant üzrədir
DROP INDEX "PollVote_pollId_userId_key";
CREATE UNIQUE INDEX "PollVote_pollId_userId_optionId_key" ON "PollVote"("pollId", "userId", "optionId");
CREATE INDEX "PollVote_pollId_userId_idx" ON "PollVote"("pollId", "userId");
