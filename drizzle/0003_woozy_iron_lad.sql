CREATE TABLE "brain_identity" (
	"id" text PRIMARY KEY DEFAULT 'singleton' NOT NULL,
	"scope" text NOT NULL,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL
);
