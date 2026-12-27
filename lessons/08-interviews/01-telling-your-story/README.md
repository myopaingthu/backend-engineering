---
title: "The interview process and your story"
summary: "What each round tests, how to talk about your projects, and what to say when you do not know."
minutes: 30
asked: often
---

# 8.1 The interview process and your story

Knowledge is half of an interview. The other half is showing it. This lesson is about the second half.

## The usual rounds

| Round | They want to know | Prepare |
| --- | --- | --- |
| Recruiter call | does it fit? | a 60-second introduction, questions, your expectations |
| Technical questions | do you understand your tools? | the interview questions of Parts 1 to 7 |
| Live coding | how do you work? | lessons 1.15 and 8.5, thinking aloud |
| Take-home task | is your code maintainable? | clear README, tests, small commits |
| System design | can you see the whole? | lessons 8.2 to 8.4 |
| Behavioural | how is it to work with you? | 5 prepared stories |

## Your introduction in 60 seconds

Present, past, future:

> "I am a full-stack developer with a focus on Node.js backends. Currently I build ... For example, I recently ... , which led to ... Before that, I worked on ... I am looking for a role where I can ..., and that is why this position interests me."

One concrete result is worth more than ten technologies.

## Stories: the STAR method

- **S**ituation: one or two sentences of context
- **T**ask: what was *your* responsibility?
- **A**ction: what did *you* do, and **why that way**?
- **R**esult: what changed? With a number, if you have one

Prepare five real stories that can answer many questions: a hard technical problem, a mistake, a conflict or disagreement, something you improved without being asked, a project under pressure.

Say "I" for your part and "we" for the team. Never invent numbers. "I did not measure it, but support tickets about it stopped" is honest and good.

## Explaining a project

Use this order, about three minutes, and let them ask for more:

1. **What and for whom**: one sentence, no technology.
2. **The hard part**: what made it interesting?
3. **The decision**: what options were there, and why did you choose this one?
4. **The result.**
5. **What you would do differently today.** This sentence shows experience more than any other.

If you use TicketRush as your example project, that could sound like this:

> "It is a booking API for events. The hard part is the moment when sales open: many people want few tickets, and they click twice. I compared row locks, optimistic locking and a single atomic update, and chose the update, because the rule fits into one statement. Repeated clicks are handled by idempotency keys in the same transaction. I tested it with 2,000 simulated buyers for 100 tickets: exactly 100 were sold. For a really large sale, I would put a waiting room in front, because all bookings of one event change the same row."

If the job is about microservices or Kafka, use OrderFlow instead. Lesson 7.10 prepares that story.

Say honestly that it is a learning project. The reasoning is what counts. And change something in it yourself, so that it really becomes yours. Every lesson has exercises for that.

## When you do not know

Nobody knows everything, and interviewers look for the edge of your knowledge on purpose.

> "I have not used Kafka in production. I know it is a partitioned log, and that order is kept per partition. I would expect ... How do you use it here?"

What you know, what you conclude, and a question. Never bluff: the next question will uncover it.

## Your questions for them

Always have some. They also show how you think.

- How does a change get from an idea to production here?
- What was your last serious incident, and what did you change afterwards?
- What would you expect from me in the first three months?
- What technical debt hurts you the most?

## Interview questions

### Tell me about a difficult bug.
Choose one where the *search* was interesting. Symptom, your guesses, how you tested each one, the cause, the fix, and what now prevents it from returning. The method matters more than the bug.

### Tell me about a mistake you made.
A real one, with consequences, told without excuses. How did you notice, how did you inform others, how did you repair it, and what process did you change? "I work too hard" is not an answer.

### Tell me about a disagreement in the team.
Show that you understood the other side: "He was worried about ..., I about ... We wrote down both options and tried each for a day." It is fine if the other person was right in the end.

### Why do you want to leave your current job?
Talk about what you are looking for, not about what is bad. "I want to work on systems with more load" works, and complaints do not.

### What are your salary expectations?
Know the market range for the role and city before the call. You may ask for their range first. If you name a number, name one you would be happy with, and say what else matters to you.

## Exercises

### Write your five stories
Four lines each: S, T, A, R. Then tell them aloud, with a clock. Two minutes per story.
<details>
<summary>Show the answer</summary>

Record yourself once. Most people find that the situation takes far too long and the result is missing. Cut the first part in half and end with the result.

</details>

## One-liners
- **Story**: "Situation, my task, what I did and why, the result."
- **Project**: "The hard part and the decision, not the list of technologies."
- **Unknown**: "Say what I know, what I would conclude, and ask."

## Read more
- [Tech Interview Handbook](https://www.techinterviewhandbook.org/)
