package main

import (
	"errors"
	"reflect"
	"testing"
	"time"
)

type fakeVM struct {
	status  string
	answers []error // successive answers to "does Kubernetes answer?"
	never   bool    // it never answers
	ran     []string
}

func (f *fakeVM) waker() vmWaker {
	return vmWaker{
		status: func() string { return f.status },
		answers: func() error {
			if f.never {
				return down
			}
			if len(f.answers) == 0 {
				return nil
			}
			e := f.answers[0]
			f.answers = f.answers[1:]
			return e
		},
		lima: func(args ...string) error {
			f.ran = append(f.ran, args[0])
			if args[0] == "start" {
				f.status = "Running"
			}
			return nil
		},
		every: time.Millisecond,
		limit: 50 * time.Millisecond,
	}
}

var down = errors.New("connection reset by peer")

// A stopped VM starts, and Wake returns once Kubernetes inside answers.
func TestWakeStopped(t *testing.T) {
	f := &fakeVM{status: "Stopped", answers: []error{down, down, nil}}
	if err := f.waker().wake(); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(f.ran, []string{"start"}) {
		t.Fatalf("ran %v", f.ran)
	}
}

// A VM Lima calls Running whose Kubernetes doesn't answer (the guest hung
// while the Mac slept) is stopped hard and started again — start alone
// does nothing to a running VM.
func TestWakeHung(t *testing.T) {
	f := &fakeVM{status: "Running", answers: []error{down, down, nil}}
	if err := f.waker().wake(); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(f.ran, []string{"stop", "start"}) {
		t.Fatalf("ran %v", f.ran)
	}
}

// A running VM that answers needs nothing.
func TestWakeAwake(t *testing.T) {
	f := &fakeVM{status: "Running"}
	if err := f.waker().wake(); err != nil {
		t.Fatal(err)
	}
	if len(f.ran) != 0 {
		t.Fatalf("ran %v", f.ran)
	}
}

// A VM that starts but whose Kubernetes never answers says so, instead of
// calling it awake.
func TestWakeNeverAnswers(t *testing.T) {
	f := &fakeVM{status: "Stopped", never: true}
	err := f.waker().wake()
	if err == nil {
		t.Fatal("woke with Kubernetes never answering")
	}
}
